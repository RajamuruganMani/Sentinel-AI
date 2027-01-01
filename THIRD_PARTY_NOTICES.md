# Third-Party Notices

This inventory is required at Phase 0 and must be completed from resolved
versions before implementation. It does not grant proprietary or paid
licenses. Original project code is MIT licensed; third-party attribution,
source and redistribution obligations remain with each dependency.

| Component | Proposed baseline | Resolved version | License | Source/use | Cost policy | Status |
|---|---:|---:|---|---|---|---|
| Python | 3.12 | 3.12.16 | PSF | Backend/scripts | Free, local | Verified |
| FastAPI | Compatible stable | 0.115.12 | MIT | Backend API | Free, OSS | M1-01 installed |
| Pydantic | v2 | 2.14.4 | MIT | Validation/contracts | Free, OSS | M1-01 installed |
| Pydantic Settings | v2 | 2.9.1 | MIT | Typed environment config | Free, OSS | M1-01 installed |
| Uvicorn | Stable | 0.34.2 | BSD-3-Clause | ASGI server | Free, OSS | M1-01 installed |
| SQLAlchemy | 2.x | 2.0.40 | MIT | Data access | Free, OSS | M1-02 installed |
| Alembic | 1.15.x | 1.15.2 | MIT | Migrations | Free, OSS | M1-02 installed |
| psycopg | 3.2.x | 3.2.7 | LGPL-3.0 | PostgreSQL driver | Free, OSS | M1-02 installed |
| PyJWT | 2.x | 2.10.1 | MIT | JWT access tokens | Free, OSS | M1-03 installed |
| pwdlib | 0.2.x | 0.2.1 | MIT | Password-hashing abstraction | Free, OSS | M1-03 installed |
| Argon2-CFFI / Argon2 bindings | 23.x/26.x | Resolved by uv lock | Apache-2.0 / BSD | Argon2id password hashing | Free, OSS | M1-03 installed |
| PostgreSQL | 16+ | 16-alpine (local) | PostgreSQL License | Primary data | Free, local | M1-02 Compose verified |
| Qdrant | Stable | TBD | Apache-2.0 | Vector retrieval | Free, self-hosted | Not installed |
| Valkey | Stable | TBD | BSD-3-Clause | Optional cache | Free, local | Not installed |
| LangGraph/LangChain | Stable OSS | TBD | MIT | Bounded investigation graph | Free, OSS | Not installed |
| Sentence Transformers | all-MiniLM-L6-v2 | Revision TBD | Apache-2.0 | Local embeddings | Free, CPU local | Not installed |
| Groq SDK | Compatible stable | TBD | Check release | Optional Free inference | Free plan only, opt-in | Not configured |
| Ollama | Stable | TBD | Check distribution/model | Optional local inference | Free, local | Not installed |
| Node.js | 22 LTS | 22.24.0 | MIT runtime | Frontend toolchain | Free, local | M1-06 verified |
| Next.js | Compatible stable | 16.5.3 | MIT | App Router dashboard | Free, OSS | M1-06 installed |
| React | 19 compatible | 19.3.1 | MIT | Frontend UI | Free, OSS | M1-06 installed |
| Tailwind CSS | 4 compatible | 4.3.3 | MIT | Styling | Free, OSS | M1-06 installed |
| TanStack Query | 5 compatible | 5.90.20 | MIT | Data fetching/caching | Free, OSS | M1-06 installed |
| Lucide React | Compatible stable | 0.468.0 | ISC | Interface icons | Free, OSS | M1-06 installed |
| Recharts | 3 compatible | Check package-lock | MIT | Optional charts | Free, OSS | M1-06 installed |
| Vitest / Testing Library | Compatible stable | Check package-lock | MIT | Unit/component tests | Free, OSS | M1-06 installed |
| Playwright | Compatible stable | 1.57.0 | Apache-2.0 | Browser tests | Free, OSS | M1-06 installed |
| Java | 21 LTS | 21.0.13.1 Temurin | GPLv2 + Classpath Exception | Simulator runtime | Free, OSS | Installed |
| Spring Boot | 3.x supported patch | TBD | Apache-2.0 | Simulator | Free, OSS | Not installed |
| Maven | Wrapper | TBD | Apache-2.0 | Simulator build | Free, OSS | Not installed |
| Prometheus | Stable | TBD | Apache-2.0 | Metrics | Free, self-hosted | Not installed |
| Docker Engine/Desktop | Compose v2 | TBD/Not installed | Check local terms | Local runtime | Personal eligibility only | Not installed |
| GitHub Actions/Pages | Current public-repo service | To reverify | Service terms | CI/static replay | Public repo limits | Not configured |

Before Phase 1, verify:

1. Package/model licenses against the exact resolved revision.
2. Docker Desktop eligibility or use Docker Engine on Linux.
3. Groq account status, model availability and account-specific quotas.
4. GitHub Actions/Pages account and repository limits.
5. Third-party actions, container images and framework licenses.

