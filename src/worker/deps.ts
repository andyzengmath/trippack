import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server';

export interface WebAuthnFns {
  generateRegistrationOptions: typeof generateRegistrationOptions;
  verifyRegistrationResponse: typeof verifyRegistrationResponse;
  generateAuthenticationOptions: typeof generateAuthenticationOptions;
  verifyAuthenticationResponse: typeof verifyAuthenticationResponse;
}

// Injected so tests can stub WebAuthn verification and move the clock.
export interface AppDeps {
  webauthn: WebAuthnFns;
  now: () => Date;
}

export type AppEnv = { Bindings: Env; Variables: { ownerId: string } };

export const realDeps: AppDeps = {
  webauthn: {
    generateRegistrationOptions,
    verifyRegistrationResponse,
    generateAuthenticationOptions,
    verifyAuthenticationResponse,
  },
  now: () => new Date(),
};
