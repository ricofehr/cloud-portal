# sign-in Specification

## Purpose
Sign-in establishes which person is using the console, through an external OpenID Connect
provider, and bounds how long that person stays signed in.

## Requirements

### Requirement: Sign-in through the identity provider
The portal SHALL sign a person in with the OpenID Connect authorization code flow, using PKCE,
against the configured provider, and SHALL verify the returned ID token (signature, issuer,
audience, expiry and nonce) before creating a session.

#### Scenario: Unauthenticated visit
- **WHEN** a person without a session opens any console page
- **THEN** the portal redirects them to the identity provider, and after a successful sign-in
  returns them to the page they asked for

#### Scenario: Tampered callback
- **WHEN** the callback carries a state that the portal did not issue, or an ID token that fails
  verification
- **THEN** no session is created and the person sees a sign-in error with a way to retry

#### Scenario: Return address outside the console
- **WHEN** the sign-in request names a return address that is not a path of the console
- **THEN** the portal ignores it and returns the person to the console home page

### Requirement: Sign-ins under way are bounded
The portal SHALL keep a bounded amount of state for sign-ins that are started and not completed,
and SHALL refuse to start another one when that bound is reached.

#### Scenario: Many sign-ins started and abandoned
- **WHEN** more sign-ins are started than the portal keeps
- **THEN** further attempts are refused with a temporary error until earlier ones complete or
  expire

### Requirement: Tokens stay on the server
The portal SHALL keep the identity provider's tokens and the platform access token on the server
and SHALL identify the browser only by an opaque session cookie that scripts cannot read and that
is sent only over HTTPS when the portal is served over HTTPS.

#### Scenario: Inspecting the browser
- **WHEN** a signed-in person inspects cookies, storage, the responses of the portal and the
  addresses it sends the browser to, sign-out included
- **THEN** they find no ID token, refresh token or platform access token

### Requirement: Platform credential from the person's identity
The portal SHALL obtain the platform access token by exchanging the person's ID token at the
cloud-in-k8s token-exchange endpoint for the configured workforce pool provider, and SHALL refuse
sign-in when the exchange is rejected.

#### Scenario: Identity not accepted by the platform
- **WHEN** the identity provider signs a person in but the platform rejects the token exchange
- **THEN** no session is created and the person is told that their identity is not accepted by
  the platform

### Requirement: Session renewal and expiry
The portal SHALL renew the platform access token before it expires for as long as the identity
provider still vouches for the person. It SHALL end the session when the provider or the platform
refuses the renewal, or when the configured idle or maximum lifetime is reached, and SHALL keep
it when the provider or the platform could not be reached.

#### Scenario: Token expires during use
- **WHEN** the platform access token of an active session reaches its expiry and the identity
  provider still renews the person's identity
- **THEN** the next console request succeeds without the person signing in again

#### Scenario: Identity revoked at the provider
- **WHEN** the identity provider refuses to renew the person's identity, or renews it for another
  subject
- **THEN** the session ends and the next console request leads to the sign-in page

#### Scenario: Provider unreachable during renewal
- **WHEN** the identity provider or the platform cannot be reached while the token is renewed
- **THEN** the request fails with a temporary error, the session is kept, and a later request
  succeeds once they answer again

### Requirement: Identity shown and sign-out
The console SHALL show who is signed in, and SHALL offer a sign-out that ends the portal session
and the identity provider session.

#### Scenario: Sign-out
- **WHEN** a signed-in person chooses to sign out
- **THEN** the session is destroyed on the server, the cookie is cleared, the person is sent
  through the provider's logout, and the old cookie no longer grants access

### Requirement: Identity providers with a private certificate
The portal SHALL sign people in through an identity provider served with a certificate of a
private authority when that authority's bundle is configured, and SHALL refuse the provider
otherwise.

#### Scenario: Provider of a configured authority
- **WHEN** the identity provider's certificate is signed by an authority in the configured bundle
- **THEN** the portal loads the provider's metadata, becomes ready and signs people in

#### Scenario: Provider of an unknown authority
- **WHEN** the identity provider's certificate is signed by an authority that is neither a system
  one nor in the configured bundle
- **THEN** the portal stays not ready and sign-in answers that it is not available
