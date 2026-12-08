import { Body, Controller, Headers, HttpCode, HttpStatus, Post } from "@nestjs/common";
import type { IncomingHttpHeaders } from "node:http";

import { haUserFrom } from "../preferences/ha-user";
import { RenderTemplateDto } from "./dto/render-template.dto";
import { TemplatesService, type RenderReply } from "./templates.service";

/**
 * "Ergebnis jetzt" (docs/api.md): HA renders a template once, read only. The person comes from HA's
 * ingress headers, so one person's typing never waits for another's.
 */
@Controller("templates")
export class TemplatesController {
  constructor(private readonly templates: TemplatesService) {}

  /** Saves nothing; an error in the template is part of the answer, not an HTTP error. */
  @Post("render")
  @HttpCode(HttpStatus.OK)
  render(
    @Headers() headers: IncomingHttpHeaders,
    @Body() dto: RenderTemplateDto,
  ): Promise<RenderReply> {
    return this.templates.render({ user: haUserFrom(headers), template: dto.template });
  }
}
