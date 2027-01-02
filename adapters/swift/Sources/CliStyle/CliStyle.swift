import Dispatch
import Foundation

#if canImport(Darwin)
	import Darwin
#elseif canImport(Glibc)
	import Glibc
#endif

/// Errors raised while the cli-style adapter resolves or runs the renderer.
public enum CliStyleError: Error {
	case notFound(String)
	case renderFailed(String)
	case invalidInput(String)
}

/// Render terminal output through cli-style, with JSON when the command is unavailable.
public struct CliStyle: Sendable {
	/// The command arguments used for every render.
	private let defaultOptions: [String]
	/// The command name or executable path to use for each render.
	private let binary: String
	/// Whether an unavailable command should raise an error.
	private let throwsWhenMissing: Bool

	/// Warn on standard error the first time a render falls back to JSON.
	private static let missingCommandWarning: Void = {
		let message = "Warning: the cli-style command is not available, so this output is unstyled.\n"
		FileHandle.standardError.write(Data(message.utf8))
	}()

	/// Set the default arguments and choose how to handle an unavailable command.
	///
	/// - Parameter options: The CLI arguments sent before any arguments supplied to `render`.
	/// - Parameter binary: The command name on PATH or the path to the executable.
	/// - Parameter throwsWhenMissing: Throw instead of returning JSON when the command is unavailable.
	public init(
		options: [String] = [],
		binary: String = "cli-style",
		throwsWhenMissing: Bool = false
	) {
		defaultOptions = options
		self.binary = binary
		self.throwsWhenMissing = throwsWhenMissing
	}

	/// Render a dictionary through `cli-style render`.
	///
	/// - Parameter renderer: The renderer name accepted by `cli-style render`.
	/// - Parameter data: The JSON-serialisable input for the renderer.
	/// - Parameter options: CLI arguments sent unchanged after the default arguments.
	/// - Returns: The rendered text, or indented JSON with sorted keys when the command is unavailable.
	/// - Throws: `CliStyleError.invalidInput` for unusable input, `CliStyleError.notFound` if requested
	///   when the command is unavailable, or `CliStyleError.renderFailed` with the command's diagnostic.
	public func render(
		_ renderer: String,
		_ data: [String: Any],
		options: [String] = []
	) throws -> String {
		guard !renderer.isEmpty else {
			throw CliStyleError.invalidInput("renderer must be a non-empty string")
		}

		guard JSONSerialization.isValidJSONObject(data) else {
			throw CliStyleError.invalidInput("data is not JSON-serialisable")
		}

		let jsonData = try Self.serialise(data)
		let resolvedBinary: String

		do {
			resolvedBinary = try Self.resolveBinary(binary)
		} catch CliStyleError.notFound(let message) {
			return try renderWhenUnavailable(data, reason: message)
		}

		let process = Process()
		process.executableURL = URL(fileURLWithPath: resolvedBinary)
		process.arguments = ["render", renderer] + defaultOptions + options
		process.environment = Self.resolveProcessEnvironment()

		let stdinPipe = Pipe()
		let stdoutPipe = Pipe()
		let stderrPipe = Pipe()
		process.standardInput = stdinPipe
		process.standardOutput = stdoutPipe
		process.standardError = stderrPipe

		do {
			try process.run()
		} catch {
			return try renderWhenUnavailable(
				data,
				reason: "cli-style could not start. \(error.localizedDescription)"
			)
		}

		// The command can fill either output pipe before it reads all of its input.
		let sendInput = DispatchWorkItem {
			Self.writeInput(jsonData, to: stdinPipe.fileHandleForWriting.fileDescriptor)
			stdinPipe.fileHandleForWriting.closeFile()
		}

		// Only the background reader writes this buffer. The caller waits for it before reading.
		var stderrData = Data()
		let readStderr = DispatchWorkItem {
			stderrData = stderrPipe.fileHandleForReading.readDataToEndOfFile()
		}

		// Callers waiting for output can occupy every thread on the shared queue.
		DispatchQueue(label: "cli-style.send-input").async(execute: sendInput)
		DispatchQueue(label: "cli-style.read-stderr").async(execute: readStderr)

		// Read stdout here while the background work sends the input and reads stderr.
		let stdoutData = stdoutPipe.fileHandleForReading.readDataToEndOfFile()
		readStderr.wait()
		sendInput.wait()
		process.waitUntilExit()

		if process.terminationStatus != 0 {
			let stderrText = String(data: stderrData, encoding: .utf8)?
				.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
			let message = stderrText.isEmpty
				? "cli-style render failed with exit code \(process.terminationStatus)"
				: stderrText

			// Shells and launchers use these exit codes when they cannot invoke a command.
			if process.terminationStatus == 126 || process.terminationStatus == 127 {
				return try renderWhenUnavailable(
					data,
					reason: "cli-style could not start. \(message)"
				)
			}

			throw CliStyleError.renderFailed(message)
		}

		// Remove the command's newline and preserve any newlines from the renderer.
		let renderedData = stdoutData.last == 0x0A ? stdoutData.dropLast() : stdoutData
		return String(data: renderedData, encoding: .utf8) ?? ""
	}

	/// Encode the renderer input in the format needed by the command or the caller.
	///
	/// - Parameter data: The validated JSON object.
	/// - Parameter options: The formatting to apply when writing JSON.
	/// - Returns: The UTF-8 JSON data.
	/// - Throws: `CliStyleError.invalidInput` if the input cannot be encoded.
	private static func serialise(
		_ data: [String: Any], options: JSONSerialization.WritingOptions = []
	) throws -> Data {
		do {
			return try JSONSerialization.data(withJSONObject: data, options: options)
		} catch {
			throw CliStyleError.invalidInput("data is not JSON-serialisable")
		}
	}

	/// Return unstyled JSON or report why the command is unavailable.
	///
	/// - Parameter data: The original renderer input.
	/// - Parameter reason: The diagnostic to include in the error.
	/// - Returns: Indented JSON with sorted keys. The first fallback also warns on standard error.
	/// - Throws: `CliStyleError.notFound` with the reason if `throwsWhenMissing` is set, or
	///   `CliStyleError.invalidInput` if the input cannot be encoded.
	private func renderWhenUnavailable(
		_ data: [String: Any], reason: String
	) throws -> String {
		if throwsWhenMissing {
			throw CliStyleError.notFound(reason)
		}

		var format: JSONSerialization.WritingOptions = [.prettyPrinted, .sortedKeys]

		if #available(macOS 10.15, *) {
			format.insert(.withoutEscapingSlashes)
		}

		let json = String(decoding: try Self.serialise(data, options: format), as: UTF8.self)

		// Swift initialises static properties once, even when several threads first access them together.
		_ = Self.missingCommandWarning
		return json
	}

	/// Send JSON to the command. If the write fails, the command's exit status decides the result.
	///
	/// - Parameter data: The serialised renderer input.
	/// - Parameter descriptor: The write end of the command's stdin pipe.
	private static func writeInput(_ data: Data, to descriptor: Int32) {
		#if canImport(Darwin)
			// Suppress SIGPIPE on this pipe so an early child exit cannot terminate the caller.
			guard fcntl(descriptor, F_SETNOSIGPIPE, 1) == 0 else {
				return
			}
		#elseif os(Linux) && canImport(Glibc)
			// Only the thread sending input blocks SIGPIPE. The child is already running.
			var blockedSignals = sigset_t()
			// Restore every signal in the writing thread's original mask.
			var previousMask = sigset_t()
			guard sigemptyset(&blockedSignals) == 0,
				sigaddset(&blockedSignals, SIGPIPE) == 0,
				pthread_sigmask(SIG_BLOCK, &blockedSignals, &previousMask) == 0
			else {
				return
			}

			defer { _ = pthread_sigmask(SIG_SETMASK, &previousMask, nil) }

			// A SIGPIPE that was pending before the write belongs to the caller.
			var pendingSignals = sigset_t()
			guard sigpending(&pendingSignals) == 0 else {
				return
			}

			// Standard signals can coalesce, so leave a previously pending SIGPIPE alone.
			let hadPendingSigpipe = sigismember(&pendingSignals, SIGPIPE) == 1
		#endif

		// Swift 5.9's default macOS target predates FileHandle.write(contentsOf:).
		data.withUnsafeBytes { bytes in
			// An empty buffer has no base address, so there is nothing to send.
			guard let start = bytes.baseAddress else {
				return
			}

			// Resume at the next byte after a partial write.
			var offset = 0
			while offset < bytes.count {
				// A write can stop early when a signal interrupts it or the child exits.
				let written = write(descriptor, start.advanced(by: offset), bytes.count - offset)
				if written > 0 {
					offset += written
					continue
				}

				if written == -1 && errno == EINTR {
					continue
				}

				#if os(Linux) && canImport(Glibc)
					if written == -1 && errno == EPIPE && !hadPendingSigpipe {
						// Poll because a caller that ignores SIGPIPE may have no signal to discard.
						var timeout = timespec(tv_sec: 0, tv_nsec: 0)
						while sigtimedwait(&blockedSignals, nil, &timeout) == -1 && errno == EINTR {
							// Another signal interrupted the poll. Try again before restoring the mask.
						}
					}
				#endif

				return
			}
		}
	}

	/**
	 * Resolve the child environment for a captured render.
	 */
	private static func resolveProcessEnvironment() -> [String: String] {
		var environment = ProcessInfo.processInfo.environment

		if isatty(STDOUT_FILENO) == 1 &&
			environment["FORCE_COLOR"] == nil &&
			environment["NO_COLOR"] == nil {
			environment["FORCE_COLOR"] = "1"
		}

		return environment
	}

	/// Find the command that will render the input.
	///
	/// - Parameter binary: An executable path or a command name to look up on PATH.
	/// - Returns: The path to the executable.
	/// - Throws: `CliStyleError.notFound` if no executable is found.
	private static func resolveBinary(_ binary: String) throws -> String {
		if binary.contains("/") {
			if FileManager.default.isExecutableFile(atPath: binary) {
				return binary
			}
			throw CliStyleError.notFound("cli-style binary not found: \(binary)")
		}

		let path = ProcessInfo.processInfo.environment["PATH"] ?? ""

		for directory in path.split(separator: ":") {
			let candidate = "\(directory)/\(binary)"
			if FileManager.default.isExecutableFile(atPath: candidate) {
				return candidate
			}
		}

		throw CliStyleError.notFound("cli-style binary not found: \(binary)")
	}
}
