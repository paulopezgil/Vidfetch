# Error handling

Errors follow **RFC 9457 (Problem Details for HTTP APIs)**.

## Format

```json
{
  "type": "https://example.com/errors/invalid-token",
  "title": "Invalid Token",
  "status": 401,
  "detail": "The token has expired.",
  "instance": "/auth/refresh"
}
```

**Required fields:**
- `type`: URI identifying the error class (don't leak implementation details)
- `title`: Short human-readable summary
- `status`: HTTP status code
- `detail`: Explanation of this specific error
- `instance`: URI of the request that caused the error

**Extensions:** Add custom fields as needed, e.g., `retry_after`, `rate_limit_reset`.

## Rules

- **Never leak stack traces** to clients. Log them server-side with a correlation ID.
- **Never leak secrets** (tokens, keys, passwords) in error responses.
- **Always include a `type` URI** so clients can programmatically handle errors.
- **Use appropriate HTTP status codes**: 400 (bad request), 401 (auth failed), 403 (forbidden), 404 (not found), 429 (rate limited), 500 (server error).

## Example

```json
{
  "type": "https://api.example.com/errors/rate-limited",
  "title": "Rate Limited",
  "status": 429,
  "detail": "You have exceeded your request quota.",
  "instance": "/api/v1/users/123",
  "retry_after": 3600
}
```

## References

- RFC 9457: https://www.rfc-editor.org/rfc/rfc9457.html
- Observability: `observability.md` (error logging)
