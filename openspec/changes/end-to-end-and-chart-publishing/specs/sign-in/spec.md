# Spec Delta

## ADDED Requirements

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
