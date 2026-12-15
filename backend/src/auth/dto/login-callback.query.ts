import { IsOptional, IsString, Matches, MaxLength } from "class-validator";

/** HA's codes are hex, our states base64url: both fit this, nothing else gets further. */
const TOKEN_TEXT = /^[A-Za-z0-9_-]+$/;
const TOKEN_MAX_LENGTH = 256;

/** What HA puts on the callback address. Missing values end as "expired", not as an error page. */
export class LoginCallbackQuery {
  @IsOptional()
  @IsString()
  @MaxLength(TOKEN_MAX_LENGTH)
  @Matches(TOKEN_TEXT)
  code?: string;

  @IsOptional()
  @IsString()
  @MaxLength(TOKEN_MAX_LENGTH)
  @Matches(TOKEN_TEXT)
  state?: string;
}
