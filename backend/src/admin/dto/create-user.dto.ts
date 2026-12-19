import {
  IsEmail,
  IsOptional,
  IsString,
  IsBoolean,
  IsIn,
  MaxLength,
  MinLength,
  Matches,
  ValidateIf,
} from "class-validator";
import {
  USERNAME_MAX_LENGTH,
  USERNAME_MIN_LENGTH,
  USERNAME_PATTERN,
} from "../../users/username.util";

export class CreateUserDto {
  /**
   * The sign-in name. Required unless an email is given, in which case older
   * clients that send only `email` get the address as the username.
   */
  @ValidateIf((o: CreateUserDto) => !o.email)
  @IsString()
  @MinLength(USERNAME_MIN_LENGTH)
  @MaxLength(USERNAME_MAX_LENGTH)
  @Matches(USERNAME_PATTERN, {
    message:
      "Username may contain only letters, numbers, and the characters . _ @ + -",
  })
  username?: string;

  /** Where outgoing email goes. Optional; an empty string or null means none. */
  @IsOptional()
  @ValidateIf((_o, v) => v !== null && v !== "")
  @IsEmail()
  @MaxLength(255)
  email?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  firstName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  lastName?: string;

  /**
   * Admin-chosen password for the new account. Mutually exclusive with
   * sendInvite. When neither is given, a temporary password is generated
   * and returned to the admin to share out-of-band.
   */
  @IsOptional()
  @IsString()
  @MinLength(12)
  @MaxLength(100)
  @Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z\d\s])/, {
    message:
      "Password must contain at least one uppercase letter, one lowercase letter, one number, and one special character",
  })
  password?: string;

  /**
   * When true, create the account without a password and email the user an
   * invite link to set one (requires SMTP to be configured).
   */
  @IsOptional()
  @IsBoolean()
  sendInvite?: boolean;

  /**
   * When true, create the account with no password: it signs in with its
   * username alone. Mutually exclusive with password and sendInvite.
   */
  @IsOptional()
  @IsBoolean()
  passwordless?: boolean;

  @IsOptional()
  @IsIn(["admin", "user"])
  role?: "admin" | "user";
}
