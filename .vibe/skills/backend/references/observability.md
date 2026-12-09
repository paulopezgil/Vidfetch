# Observability

Observability is the ability to understand the state of a system from its external outputs: **traces**, **metrics**, and **logs**.

## OpenTelemetry

Use **OpenTelemetry** for collecting and exporting traces, metrics, and logs. It's a standard, language-agnostic framework.

### Traces

A trace represents one request end-to-end. Each operation (HTTP request, database query, external API call) is a **span** with:
- Operation name (e.g., "POST /api/users")
- Start and end time
- Status (success, error, partial failure)
- Attributes (request ID, user ID, etc.)
- Events (checkpoints, errors, logs within the span)
- Parent span (for context propagation)

Include a **correlation ID** (or trace ID) in every request and response header to link logs and traces.

### Metrics

Collect metrics on:
- Request rate (requests per second by endpoint, status code)
- Latency (p50, p95, p99 by endpoint)
- Error rate (errors per second by type)
- Business metrics (users created, transactions completed, etc.)

### Logs

Structured logs (JSON) make them queryable and correlatable:

```json
{
  "timestamp": "2026-12-03T10:30:00Z",
  "level": "INFO",
  "message": "User login successful",
  "trace_id": "abc123def456",
  "user_id": "usr_789",
  "endpoint": "POST /auth/login",
  "duration_ms": 45
}
```

**Rules:**
- Use structured JSON (key-value pairs), not plain text.
- Include a `trace_id` or `correlation_id` for linking to traces.
- Never log secrets (tokens, passwords, API keys, PII).
- Include context (user ID, request ID, endpoint) for debugging.

## Instrumentation

Instrument:
- HTTP request entry/exit (framework middleware)
- Database queries (query time, rows affected)
- External API calls (latency, retries)
- Business events (login, payment, etc.)
- Errors (with stacktrace in trace, not log)

Stack-specific instrumentation: see `framework.md`.

## References

- OpenTelemetry: https://opentelemetry.io/
- Dash0 skill (recommended): <!-- link: add -->
- API contract: `api-contract.md`
- Errors: `errors.md`
