import { Test, TestingModule } from '@nestjs/testing';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { PasswordResetService } from './password-reset.service';
import { OtpRateLimitGuard } from './guards/otp-rate-limit.guard';

describe('AuthController', () => {
  let controller: AuthController;

  const mockAuthService = {
    register: jest.fn(),
    verifyOtp: jest.fn(),
    resendOtp: jest.fn(),
    login: jest.fn(),
    registerAdmin: jest.fn(),
    loginAdmin: jest.fn(),
  };

  const mockPasswordResetService = {
    requestForgotPassword: jest.fn(),
    resendForgotPasswordOtp: jest.fn(),
    verifyForgotPasswordOtp: jest.fn(),
    resetPassword: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        {
          provide: AuthService,
          useValue: mockAuthService,
        },
        {
          provide: PasswordResetService,
          useValue: mockPasswordResetService,
        },
        OtpRateLimitGuard,
      ],
    }).compile();

    controller = module.get<AuthController>(AuthController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
