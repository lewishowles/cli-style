#!/usr/bin/env bash
# Checks that the packed package gives TypeScript users working declarations.
#
# Packs the package, installs the tarball into a temporary project outside this
# repository and compiles the type consumer against it. Run it from the package
# root, as bun run check:packed-types does.

set -euo pipefail

# Runs the packed type check. The temporary project is left in place so a failed
# install or compile can be inspected.
main() {
	# The temporary project, kept outside this repository so the package cannot
	# resolve to its own source files and hide a packaging mistake.
	local temp_dir
	temp_dir="$(mktemp -d)"

	npm pack --pack-destination "$temp_dir" --silent > /dev/null

	# The tarball npm pack wrote, after its prepack step generated the
	# declarations. It is the only file in the new folder, which is safer than
	# reading the name from npm pack's output, where prepack output can also appear.
	local tarball_paths=("$temp_dir"/*.tgz)

	cp tests/types/consumer.ts "$temp_dir/consumer.ts"
	cp tests/types/tsconfig.json "$temp_dir/tsconfig.json"
	printf '{"private":true,"type":"module"}\n' > "$temp_dir/package.json"

	npm install --prefix "$temp_dir" --ignore-scripts --no-audit --no-fund "${tarball_paths[0]}"
	./node_modules/.bin/tsc --project "$temp_dir/tsconfig.json"

	printf 'Packed type check passed in %s\n' "$temp_dir"
}

main "$@"
