#!/usr/bin/env bash
# The single most important test in the project (PRD §22.2):
# the C# and TypeScript simulations must produce byte-identical golden vectors.
set -euo pipefail

cd "$(dirname "$0")/.."

echo "› building C# simulation"
dotnet build -v q --nologo >/dev/null

echo "› running C# vectors"
csharp="$(dotnet run --project tools/RedHands.Vectors --no-build)"
printf '%s' "$csharp" > /tmp/redhands-vectors-csharp.json

echo "› running TypeScript vectors"
typescript="$(cd web && bun src/sim/vectors.ts)"
printf '%s' "$typescript" > /tmp/redhands-vectors-ts.json

if [ "$csharp" = "$typescript" ]; then
  echo "✓ deterministic: C# and TypeScript agree on all $(echo "$csharp" | grep -c '"id"') scenarios"
  exit 0
fi

echo "✗ DESYNC between implementations:" >&2
diff -u /tmp/redhands-vectors-csharp.json /tmp/redhands-vectors-ts.json >&2 || true
exit 1
