import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Request } from 'express';
import { AcademicYearsService } from './academic-years.service';
import { CreateAcademicYearDto } from './dto/create-academic-year.dto';
import { UpdateAcademicYearDto } from './dto/update-academic-year.dto';
import { SelectAcademicYearDto } from './dto/select-academic-year.dto';
import { AuthGuard } from '../auth/auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { user_role } from '../../generated/prisma/client';

interface AuthenticatedAdminRequest extends Request {
  user: {
    sub: number;
    role: user_role;
    sid?: string;
  };
}

@Controller('academic-years')
@UseGuards(AuthGuard, RolesGuard)
export class AcademicYearsController {
  constructor(private readonly academicYearsService: AcademicYearsService) {}

  @Get()
  @Roles(user_role.ADMIN)
  findAll() {
    return this.academicYearsService.findAll();
  }

  @Get('active')
  findActive() {
    return this.academicYearsService.findActive();
  }

  @Get('selected')
  @Roles(user_role.ADMIN)
  getSelected(@Req() req: AuthenticatedAdminRequest) {
    return this.academicYearsService.getSelectedForAdmin(
      req.user.sub,
      req.user.sid,
    );
  }

  @Get('access')
  @Roles(user_role.ADMIN)
  getAccessStatus(
    @Req() req: AuthenticatedAdminRequest,
    @Headers('x-academic-year-id') headerAcademicYearId?: string,
  ) {
    return this.academicYearsService.getAccessStatus(
      req.user.sub,
      req.user.sid,
      headerAcademicYearId,
    );
  }

  @Post('select')
  @HttpCode(HttpStatus.OK)
  @Roles(user_role.ADMIN)
  selectForAdmin(
    @Req() req: AuthenticatedAdminRequest,
    @Body() dto: SelectAcademicYearDto,
  ) {
    return this.academicYearsService.selectForAdmin(
      req.user.sub,
      req.user.sid,
      dto,
    );
  }

  @Get(':id')
  @Roles(user_role.ADMIN)
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.academicYearsService.findOne(id);
  }

  @Post()
  @Roles(user_role.ADMIN)
  create(@Body() dto: CreateAcademicYearDto) {
    return this.academicYearsService.create(dto);
  }

  @Patch(':id')
  @Roles(user_role.ADMIN)
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateAcademicYearDto,
  ) {
    return this.academicYearsService.update(id, dto);
  }

  @Patch(':id/activate')
  @Roles(user_role.ADMIN)
  activate(@Param('id', ParseIntPipe) id: number) {
    return this.academicYearsService.activate(id);
  }

  @Patch(':id/lock')
  @Roles(user_role.ADMIN)
  lock(@Param('id', ParseIntPipe) id: number) {
    return this.academicYearsService.lock(id);
  }

  @Patch(':id/unlock')
  @Roles(user_role.ADMIN)
  unlock(@Param('id', ParseIntPipe) id: number) {
    return this.academicYearsService.unlock(id);
  }
}
