# Authentication and authorization

**Authentication** = proving who you are (login with credentials).  
**Authorization** = proving what you're allowed to do (do you have permission?).

## Principles

- **Check on every request:** Never trust that the client is authenticated.
- **Deny by default:** Only allow what you explicitly permit.
- **Server-side validation:** Never trust client claims about permissions.
- **Secure token handling:** Store tokens securely; transmit over HTTPS only; include expiration and refresh mechanisms.

## Tokens

If using bearer tokens (JWT, etc.):
- Transmit in `Authorization: Bearer <token>` header (not URL, not cookie).
- Validate the signature server-side on every request.
- Include expiration (`exp` claim); refuse expired tokens.
- Implement token refresh to extend sessions without re-login.
- Never leak token contents in logs or errors.

## Sessions

If using session cookies:
- Use secure (HTTPS-only), HTTP-only cookies.
- Include expiration and rotation.
- Validate session ID on every request.
- Invalidate on logout or timeout.

## Passwords

- Never store plaintext; use a strong hash (bcrypt, Argon2).
- Require minimum complexity server-side.
- Implement rate limiting on login attempts.
- Support password reset via secure token.

## Multi-factor authentication (MFA)

- Recommended for privileged operations.
- Implement via TOTP or SMS (or third-party).
- Stack-specific details: see `framework.md`.

## References

- API contract: `api-contract.md`
- Errors: `errors.md` (401 for auth failures, 403 for forbidden)
- Observability: `observability.md` (log auth events, not tokens)
