import { readJson, route } from "@/server/http";
import { beginSignup } from "@/server/passkeys";

export const POST = route(async (request: Request) => Response.json(await beginSignup(await readJson(request))));
