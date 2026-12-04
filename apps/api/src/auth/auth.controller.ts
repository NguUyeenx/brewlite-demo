import { Body, Controller, Get, HttpCode, HttpStatus, Patch, Post, Req, UseGuards } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiProperty,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { AuthService, AuthenticationResponse } from './auth.service';
import { ChangePasswordDto } from './dto/change-password.dto';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import type { AccountIdentity } from './strategies/jwt.strategy';
import { UserRole } from '../users/user.entity';

class AuthenticatedUserDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty()
  fullName: string;

  @ApiProperty({ format: 'email' })
  email: string;

  @ApiProperty({ enum: UserRole })
  role: UserRole;
}

class AuthenticationResponseDto implements AuthenticationResponse {
  @ApiProperty({ type: AuthenticatedUserDto })
  user: AuthenticatedUserDto;

  @ApiProperty({ description: 'Short-lived bearer access token' })
  accessToken: string;
}

@ApiTags('Authentication')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('bearer')
  @ApiOkResponse({ type: AuthenticatedUserDto })
  me(@Req() { user }: { user: AccountIdentity }) {
    return { id: user.userId, fullName: user.fullName, email: user.email, role: user.role };
  }

  @Patch('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Update own display name and/or email address' })
  @ApiOkResponse({ type: AuthenticationResponseDto })
  @ApiBadRequestResponse({ description: 'Validation failed, empty update, or INVALID_CURRENT_PASSWORD.' })
  @ApiUnauthorizedResponse({ description: 'A valid bearer token is required.' })
  @ApiConflictResponse({ description: 'EMAIL_ALREADY_REGISTERED' })
  updateProfile(
    @Req() { user }: { user: AccountIdentity },
    @Body() input: UpdateProfileDto,
  ): Promise<AuthenticationResponse> {
    return this.authService.updateProfile(user.userId, input);
  }

  @Patch('me/password')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Change own password and revoke previous sessions' })
  @ApiOkResponse({ type: AuthenticationResponseDto })
  @ApiBadRequestResponse({ description: 'Validation failed, INVALID_CURRENT_PASSWORD, or PASSWORD_UNCHANGED.' })
  @ApiUnauthorizedResponse({ description: 'A valid bearer token is required.' })
  changePassword(
    @Req() { user }: { user: AccountIdentity },
    @Body() input: ChangePasswordDto,
  ): Promise<AuthenticationResponse> {
    return this.authService.changePassword(user.userId, input);
  }

  @Post('register')
  @ApiOperation({ summary: 'Register a user and issue an access token' })
  @ApiCreatedResponse({ type: AuthenticationResponseDto })
  @ApiBadRequestResponse({ description: 'The request failed validation.' })
  @ApiConflictResponse({ description: 'The email is already registered.' })
  register(@Body() input: RegisterDto): Promise<AuthenticationResponse> {
    return this.authService.register(input);
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Log in and issue an access token' })
  @ApiOkResponse({ type: AuthenticationResponseDto })
  @ApiBadRequestResponse({ description: 'The request failed validation.' })
  @ApiUnauthorizedResponse({ description: 'Email or password is incorrect.' })
  login(@Body() input: LoginDto): Promise<AuthenticationResponse> {
    return this.authService.login(input);
  }
}
