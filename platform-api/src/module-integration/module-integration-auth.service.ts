import {
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Request } from 'express';
import { timingSafeEqual } from 'node:crypto';
import {
  INTEGRATION_MODULE_ASSERTION_HEADER,
  INTEGRATION_MODULE_CREDENTIAL_HEADER,
  isIntegrationModuleId,
  type IntegrationModuleId,
} from '@cocsi-mg/eevee-integration-module/legacy-assessment';
import { ModuleSessionService } from 'src/platform/modules/module-session.service';
import { UserService } from 'src/user/user.service';
import { JwtPayload } from 'src/auth/jwt.interface';

export interface ModuleIntegrationPrincipal {
  moduleId: IntegrationModuleId;
  user: JwtPayload;
}

function environmentSuffix(moduleId: IntegrationModuleId) {
  return moduleId.replace(/[^a-z0-9]/gi, '_').toUpperCase();
}

// wire id difere do catalog id pro GLACEON.
const PLATFORM_MODULE_ID_BY_WIRE_ID: Partial<Record<IntegrationModuleId, string>> = {
  'terraform-ansible-practice': 'glaceon',
};

function platformModuleIdFor(moduleId: IntegrationModuleId): string {
  return PLATFORM_MODULE_ID_BY_WIRE_ID[moduleId] ?? moduleId;
}

function equalOpaqueValues(left: string, right: string) {
  const leftBytes = Buffer.from(left);
  const rightBytes = Buffer.from(right);
  return (
    leftBytes.length === rightBytes.length &&
    timingSafeEqual(leftBytes, rightBytes)
  );
}

@Injectable()
export class ModuleIntegrationAuthService {
  constructor(
    private readonly config: ConfigService,
    private readonly sessions: ModuleSessionService,
    private readonly users: UserService,
  ) {}

  async authenticate(request: Request): Promise<ModuleIntegrationPrincipal> {
    const claimedModule = request.header('X-EEVEE-Integration-Module');
    if (!isIntegrationModuleId(claimedModule)) {
      throw new UnauthorizedException('Módulo de integração inválido.');
    }

    const credential = request.header(INTEGRATION_MODULE_CREDENTIAL_HEADER);
    const configured = this.config
      .get<string>(
        `INTEGRATION_MODULE_${environmentSuffix(claimedModule)}_SERVICE_CREDENTIAL`,
      )
      ?.trim();
    if (!configured || configured.length < 32) {
      throw new ServiceUnavailableException(
        'A credencial de integração do módulo não está configurada.',
      );
    }
    if (!credential || !equalOpaqueValues(credential, configured)) {
      throw new UnauthorizedException('Credencial de integração inválida.');
    }

    const assertion = request.header(INTEGRATION_MODULE_ASSERTION_HEADER);
    if (!assertion) {
      throw new UnauthorizedException('Asserção de usuário ausente.');
    }
    const session = this.sessions.verifyAssertion(
      platformModuleIdFor(claimedModule),
      assertion,
    );
    const user = await this.users.findOne(session.userId);
    if (!user) {
      throw new UnauthorizedException('Conta indisponível.');
    }
    return {
      moduleId: claimedModule,
      user: { userId: user.id, email: user.email, role: user.role },
    };
  }
}
