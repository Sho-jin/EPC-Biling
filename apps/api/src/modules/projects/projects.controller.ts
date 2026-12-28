import { Controller, Get, Post, Body, Param, UseGuards, BadRequestException } from '@nestjs/common';
import { ProjectsService, CreateProjectDto, CreateContractDto } from './projects.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { ProjectScopeGuard } from '../auth/guards/project-scope.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '@epc-billflow/shared';
import { TokenPayload } from '../auth/auth.service';

@Controller('projects')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ProjectsController {
  constructor(private readonly projectsService: ProjectsService) {}

  @Post()
  @Roles(UserRole.SYSTEM_ADMIN, UserRole.COMPANY_ADMIN)
  async createProject(
    @Body() dto: CreateProjectDto,
    @CurrentUser() user: TokenPayload
  ) {
    const companyId =
      user.role === UserRole.SYSTEM_ADMIN ? dto.companyId : user.companyId;

    if (!companyId) {
      throw new BadRequestException('companyId is required when a System Admin creates a project');
    }

    return this.projectsService.createProject({
      ...dto,
      companyId,
    });
  }

  @Get()
  async listProjects(@CurrentUser() user: TokenPayload) {
    return this.projectsService.listProjects(user);
  }

  @Get(':id')
  @UseGuards(ProjectScopeGuard)
  async getProject(@Param('id') id: string) {
    return this.projectsService.getProjectById(id);
  }

  @Post(':id/users')
  @UseGuards(ProjectScopeGuard)
  @Roles(UserRole.SYSTEM_ADMIN, UserRole.COMPANY_ADMIN, UserRole.PROJECT_MANAGER)
  async assignUser(
    @Param('id') projectId: string,
    @Body() body: { userId: string; role: string }
  ) {
    return this.projectsService.assignUserToProject(projectId, body.userId, body.role);
  }

  @Post(':id/contracts')
  @UseGuards(ProjectScopeGuard)
  @Roles(UserRole.SYSTEM_ADMIN, UserRole.COMPANY_ADMIN)
  async createContract(
    @Param('id') projectId: string,
    @Body() dto: CreateContractDto
  ) {
    return this.projectsService.createContract(projectId, dto);
  }

  @Get(':id/contracts')
  @UseGuards(ProjectScopeGuard)
  async getContracts(@Param('id') projectId: string) {
    return this.projectsService.getContracts(projectId);
  }
}
