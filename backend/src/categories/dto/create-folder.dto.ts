import { IsNotEmpty, IsString, MaxLength } from "class-validator";

import { IsPlainName } from "../../common/pipes/is-plain-name";
import { CATEGORY_PATH_MAX_LENGTH } from "../categories.constants";

export class CreateFolderDto {
  /** Full folder path, e.g. "Haus/Pool". */
  @IsString()
  @IsNotEmpty()
  @MaxLength(CATEGORY_PATH_MAX_LENGTH)
  @IsPlainName({ folder: "parent" })
  path!: string;
}
