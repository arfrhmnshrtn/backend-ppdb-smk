import { Test, TestingModule } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { Reflector } from '@nestjs/core';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';
import { OtpRateLimitGuard } from '../auth/guards/otp-rate-limit.guard';

describe('UsersController', () => {
  let controller: UsersController;

  const mockUsersService = {
    findByJurusan: jest.fn(),
    getRegistrationStatus: jest.fn(),
    getAdminProfile: jest.fn(),
    updateAdminProfile: jest.fn(),
    requestPhoneChangeOtp: jest.fn(),
    verifyPhoneChangeOtp: jest.fn(),
    updateAdminPassword: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [UsersController],
      providers: [
        {
          provide: UsersService,
          useValue: mockUsersService,
        },
        {
          provide: JwtService,
          useValue: { verifyAsync: jest.fn() },
        },
        Reflector,
        OtpRateLimitGuard,
      ],
    }).compile();

    controller = module.get<UsersController>(UsersController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
