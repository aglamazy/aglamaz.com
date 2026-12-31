export interface IUser {
  email: string;
  email_verified: boolean;
  name: string;
  picture: string;
  user_id: string;
  needsCredentialSetup?: boolean;
}
