import { IsString, Matches, MaxLength } from "class-validator";

/** Our codes are base64url (`login-codes.ts`): nothing else gets further. */
const CODE_TEXT = /^[A-Za-z0-9_-]+$/;
const CODE_MAX_LENGTH = 128;

/** The one-time code from HomeAce's address, which the page exchanges for the key half. */
export class RedeemLoginCodeDto {
  @IsString()
  @MaxLength(CODE_MAX_LENGTH)
  @Matches(CODE_TEXT)
  code!: string;
}
