declare module 'jsonwebtoken' {
  export type Secret = string | Buffer;
  export interface SignOptions {
    expiresIn?: string | number | undefined;
    [key: string]: any;
  }
  export interface VerifyOptions {
    [key: string]: any;
  }
  export interface JwtPayload {
    [key: string]: any;
  }
  export function sign(
    payload: string | object | Buffer,
    secretOrPrivateKey: Secret,
    options?: SignOptions
  ): string;
  export function verify(
    token: string,
    secretOrPublicKey: Secret,
    options?: VerifyOptions
  ): string | JwtPayload;
}
