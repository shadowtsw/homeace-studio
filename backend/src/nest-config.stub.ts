import { Global, Injectable, Module, type DynamicModule } from "@nestjs/common";

/**
 * Stands in for `@nestjs/config` in tests that build the whole app: it is an ES module, which Jest
 * cannot load here, and the app uses only these two names of it. It reads the environment as it is
 * and no .env file: a local one must never choose a real Home Assistant for a test.
 *
 * @example jest.mock("@nestjs/config", () => jest.requireActual<object>("./nest-config.stub"));
 */
@Injectable()
export class ConfigService {
  get(key: string): string | undefined {
    return process.env[key];
  }
}

@Global()
@Module({ providers: [ConfigService], exports: [ConfigService] })
export class ConfigModule {
  static forRoot(): DynamicModule {
    return { module: ConfigModule };
  }
}
