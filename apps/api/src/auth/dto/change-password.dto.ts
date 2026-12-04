import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength, Validate } from 'class-validator';
import { MvpPasswordPolicyConstraint } from './register.dto';

export class ChangePasswordDto {
  @ApiProperty({
    description: 'Current account password for verification.',
    writeOnly: true,
    maxLength: 1024,
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(1024)
  currentPassword: string;

  @ApiProperty({
    minLength: 8,
    description: 'At least 8 characters and no more than 72 UTF-8 bytes.',
    writeOnly: true,
  })
  @IsString()
  @IsNotEmpty()
  @Validate(MvpPasswordPolicyConstraint)
  newPassword: string;
}
