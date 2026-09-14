import 'reflect-metadata';
import { ModulesContainer, NestFactory } from '@nestjs/core';
import { RequestMethod } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import { Express, NextFunction, Request, Response } from 'express';
import { AppModule } from './app.module';
import { Configuration } from './config/settings';
import { exactCors, parserErrors, safeException, SecurityMiddleware } from './common/http';
import { documentAuthentication, redocHtml } from './common/openapi';

export async function createApplication() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { logger: false, abortOnError: false });
  const settings = app.get(Configuration).value;
  app.disable('x-powered-by');
  app.set('trust proxy', false);
  const security = new SecurityMiddleware();
  app.use(security.use.bind(security));
  app.use(cookieParser());
  app.setGlobalPrefix(settings.apiV1Prefix.slice(1), { exclude: [{ path: '/', method: RequestMethod.GET }] });
  app.use(exactCors(settings.corsOrigins));
  app.useBodyParser('json', { strict: false });
  app.useBodyParser('urlencoded', { extended: false });
  app.use(parserErrors);
  const document = SwaggerModule.createDocument(app, new DocumentBuilder().setTitle(settings.appName)
    .setDescription('REST API for the EduVault learning resource platform.').setVersion('0.13.0').addBearerAuth()
    .addCookieAuth('eduvault_media',undefined,'eduvault_media').addCookieAuth('eduvault_refresh',undefined,'eduvault_refresh').build(),
    { operationIdFactory: (controller,method) => controller+'_'+method });
  documentAuthentication(document,app.get(ModulesContainer));
  SwaggerModule.setup('docs', app, document, { jsonDocumentUrl: '/openapi.json' });
  const expressApplication: Express = app.getHttpAdapter().getInstance();
  expressApplication.get('/redoc',(_request: Request,response: Response) => response.type('html').send(redocHtml));
  // Express supplies automatic HEAD and otherwise a generic 404 for a known
  // path with the wrong method. The reference API returns 405 / Allow instead.
  const routes = Object.entries(document.paths).map(([path,operations]) => ({
    pattern: new RegExp('^'+path.split('/').map(part => /^\{[^}]+\}$/.test(part) ? '[^/]+' : part.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('/')+'$'),
    methods: Object.keys(operations).filter(method => ['get','post','put','patch','delete','options','head'].includes(method)).map(method => method.toUpperCase()),
  }));
  app.use((request: Request,response: Response,next: NextFunction) => {
    const route = routes.find(entry => entry.pattern.test(request.path));
    if (route && !routes.some(entry => entry.pattern.test(request.path) && entry.methods.includes(request.method))) {
      response.set('Allow',route.methods[0]!).status(405).json({ detail: 'Method Not Allowed' }); return;
    }
    next();
  });
  app.enableShutdownHooks();
  await app.init();
  // Keep out-of-prefix and unmatched-path responses JSON as well. This also
  // covers adapter-level misses that do not become Nest HttpExceptions.
  app.use((_request: Request,response: Response) => response.status(404).json({ detail: 'Not Found' }));
  return app;
}
async function main(): Promise<void> {
  const app = await createApplication();
  const settings = app.get(Configuration).value;
  await app.listen(settings.port, settings.host);
  // IPC exists only under our development supervisor. Close the actual Nest
  // child gracefully before a restart; never leave a watch-mode grandchild.
  if (process.send) {
    let stopping = false;
    process.on('message',(message: unknown) => {
      if (!stopping && message && typeof message === 'object' && 'type' in message && message.type === 'eduvault:shutdown') {
        stopping = true;
        void app.close().then(() => { process.disconnect?.(); },error => { safeException(error); process.exitCode = 1; process.disconnect?.(); });
      }
    });
    process.send({ type: 'eduvault:ready' });
  }
}
if (require.main === module) main().catch(error => { safeException(error); process.exitCode = 1; });
