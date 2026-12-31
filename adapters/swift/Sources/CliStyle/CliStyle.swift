import Dispatch
import Foundation
#if canImport(Darwin)
import Darwin
#elseif canImport(Glibc)
import Glibc
#endif

/**
 * Errors raised while the cli-style adapter resolves or runs the renderer.
 */
public enum CliStyleError: Error {
	case notFound(String)
	case renderFailed(String)
	case invalidInput(String)
}

/**
 * Options for controlling cli-style render behaviour.
 */
public struct CliStyleOptions {
	// Binary path or command name.
	public var binary: String = "cli-style"

	// Profile name such as human, agent, or json.
	public var profile: String? = nil

	// Terminal width in characters.
	public var width: Int? = nil

	// Force plain text output.
	public var isPlain: Bool = false

	// Disable colour output.
	public var isNoColour: Bool = false

	// Disable Unicode symbols.
	public var isNoUnicode: Bool = false

	// Additional arguments passed through to the binary.
	public var extraArgs: [String] = []

	/// Throw `CliStyleError.notFound` when the cli-style command is missing or cannot start.
	public var throwsWhenMissing: Bool = false

	/**
	 * Create render options. Every argument has a default, so callers only pass what they change.
	 */
	public init(
		binary: String = "cli-style",
		profile: String? = nil,
		width: Int? = nil,
		isPlain: Bool = false,
		isNoColour: Bool = false,
		isNoUnicode: Bool = false,
		extraArgs: [String] = [],
		throwsWhenMissing: Bool = false
	) {
		self.binary = binary
		self.profile = profile
		self.width = width
		self.isPlain = isPlain
		self.isNoColour = isNoColour
		self.isNoUnicode = isNoUnicode
		self.extraArgs = extraArgs
		self.throwsWhenMissing = throwsWhenMissing
	}
}

/// Render terminal output through cli-style, with plain text when the command is missing or cannot start.
public enum CliStyle {

	/// Render a dictionary through `cli-style render` or return plain text when the command is unavailable.
	///
	/// - Parameter renderer: Stable renderer name accepted by `cli-style render`.
	/// - Parameter data: JSON-serialisable renderer input.
	/// - Parameter options: Render options including binary path and output flags.
	/// - Returns: The rendered text. If the command is missing or cannot start, only renderer names
	///   without their own plain layout return sorted, indented fields.
	/// - Throws: `CliStyleError.notFound` if the command is missing or cannot start and
	///   `options.throwsWhenMissing` is set. Invalid input and other render failures also throw.
	public static func render(
		_ renderer: String,
		data: [String: Any],
		options: CliStyleOptions = .init()
	) throws -> String {
		if renderer.isEmpty {
			throw CliStyleError.invalidInput("renderer must be a non-empty string")
		}

		let resolvedBinary: String

		do {
			resolvedBinary = try resolveBinary(options.binary)
		} catch CliStyleError.notFound(let message) {
			return try renderWhenUnavailable(renderer, data: data, options: options, reason: message)
		}

		let jsonData: Data

		do {
			jsonData = try JSONSerialization.data(withJSONObject: data)
		} catch {
			throw CliStyleError.invalidInput("data is not JSON-serialisable")
		}

		var arguments = ["render", renderer]

		if let profile = options.profile {
			arguments += ["--profile", profile]
		}

		if let width = options.width {
			arguments += ["--width", String(width)]
		}

		if options.isPlain {
			arguments.append("--plain")
		}

		if options.isNoColour {
			arguments.append("--no-colour")
		}

		if options.isNoUnicode {
			arguments.append("--no-unicode")
		}

		arguments += options.extraArgs

		let process = Process()
		process.executableURL = URL(fileURLWithPath: resolvedBinary)
		process.arguments = arguments
		process.environment = resolveProcessEnvironment()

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
				renderer, data: data, options: options,
				reason: "cli-style could not start. \(error.localizedDescription)"
			)
		}

		// The command can fill either output pipe before it reads all of its input.
		let sendInput = DispatchWorkItem {
			writeInput(jsonData, to: stdinPipe.fileHandleForWriting.fileDescriptor)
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
					renderer, data: data, options: options, reason: "cli-style could not start. \(message)"
				)
			}

			throw CliStyleError.renderFailed(message)
		}

		// Remove the command's newline and preserve any newlines from the renderer.
		let renderedData = stdoutData.last == 0x0A ? stdoutData.dropLast() : stdoutData
		return String(data: renderedData, encoding: .utf8) ?? ""
	}

	/// Render plain text or report why the command is unavailable, according to the caller's options.
	///
	/// - Parameter renderer: The renderer whose plain text is needed.
	/// - Parameter data: The original input for the plain-text renderer.
	/// - Parameter options: The caller's preference for unavailable commands.
	/// - Parameter reason: The diagnostic to report when `throwsWhenMissing` is set.
	/// - Returns: The renderer's plain-text output.
	/// - Throws: `CliStyleError.notFound` with the reason if `options.throwsWhenMissing` is set.
	private static func renderWhenUnavailable(
		_ renderer: String, data: [String: Any], options: CliStyleOptions, reason: String
	) throws -> String {
		if options.throwsWhenMissing {
			throw CliStyleError.notFound(reason)
		}

		return PlainText.render(renderer, data: data)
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

	/**
	 Resolve a command name or executable path for subprocess use.

	 - parameter binary: Binary path or command name.
	 - returns: Resolved executable path.
	 - throws: `CliStyleError.notFound` if the binary cannot be found.
	 */
	public static func resolveBinary(_ binary: String) throws -> String {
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
