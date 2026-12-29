# Cost, Limits and Hardware Verification

## Zero-cost contract

- `ZERO_COST_MODE=true` is mandatory for local and CI defaults.
- Supported live providers are only verified Free-tier Groq or local Ollama.
- Mock/replay is explicit, deterministic and never presented as live inference.
- No paid fallback, billing credential, paid hosting, paid observability or
  paid evaluation SaaS.
- Public replay uses static GitHub Pages or a zero-cost static alternative.

## Confirmed account-independent limits

| Setting | Default |
|---|---:|
| Maximum concurrent model calls | 1 |
| Completion calls per investigation | 4 |
| One bounded repair call | Included in the 4-call cap |
| Investigations per day | 10 |
| Maximum input tokens per call | 4,000 |
| Maximum output tokens per call | 800 |
| Groq attempt deadline | 180 seconds |
| Ollama attempt deadline | 300 seconds |
| Maximum import size | 5 MB |
| Maximum import lines | 10,000 |
| Maximum individual log line | 16 KB |

These are application caps, not proof of Groq entitlement. Account-specific
limits must be entered in `.env` after manual console verification.

## Verified hardware

Measured on 29 December 2026:

| Check | Result |
|---|---|
| OS | Windows 11 Home Single Language, version 10.0.22000, 64-bit |
| RAM | 7.75 GiB |
| Free disk on C: | 24 GiB |
| Free disk on D: | 206.82 GiB |
| Git | 2.35.1 |
| Java | Eclipse Temurin 21.0.13.1 |
| Python | 3.10.2 - below proposed Python 3.12 baseline |
| Node.js | 16.14.2 - below proposed Node.js 22 baseline |
| Docker | Not found |
| Maven/uv | Not found |

The current host should use the Lite profile. Before installation, verify WSL2
and virtualization support if Docker Desktop is used. Keep heavy services
separate and monitor Docker memory/disk usage.

## Tool verification checklist

- [ ] Install or verify Python 3.12 and a lockable environment (`uv` or venv).
- [ ] Install Node.js 22 LTS and `npm`.
- [ ] Install Java 21 remains installed; verify Maven Wrapper in the simulator.
- [ ] Verify Docker Engine/Compose v2 or eligible Docker Desktop Personal.
- [ ] Pin container versions/digests and package lockfiles.
- [ ] Pin embedding model revision.
- [ ] Run `docker run --rm hello-world` once Docker is available.
- [ ] Inspect actual RAM/disk before enabling the live and standard profiles.

## Groq verification

Groq is disabled until all of these are manually confirmed:

- [ ] Account is on Free tier and no payment method is configured.
- [ ] Synthetic-only opt-in is enabled.
- [ ] Candidate model is enabled for the account.
- [ ] RPM, RPD, TPM, TPD and any additional quotas are recorded.
- [ ] Data-use terms are reviewed from the current console.
- [ ] Conservative values are placed in `.env`.

If any condition fails, use mock or Ollama. Never silently fall back to a
billable provider.

## Ollama and embedding policy

- Ollama must remain on a loopback/local endpoint.
- Model licenses and memory/disk use must be checked before download.
- Embeddings run locally with CPU batching and the pinned
  `all-MiniLM-L6-v2` revision.
- No remote model endpoint or hosted Ollama mode is permitted.

## GitHub verification

- [ ] Repository visibility and public Pages eligibility confirmed.
- [ ] Standard GitHub-hosted runner use is enabled.
- [ ] Artifact retention is short and workflow runtime is bounded.
- [ ] Fine-grained read/write tokens are documented only in the future runtime.
- [ ] No live issue write is enabled in CI.

