import { Module, Global } from '@nestjs/common';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { RolesGuard } from './guards/roles.guard';
import { ProjectScopeGuard } from './guards/project-scope.guard';

@Global()
@Module({
  controllers: [AuthController],
  providers: [AuthService, JwtAuthGuard, RolesGuard, ProjectScopeGuard],
  exports: [AuthService, JwtAuthGuard, RolesGuard, ProjectScopeGuard],
})
export class AuthModule {}
