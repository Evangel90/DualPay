import { route } from "@/server/http";
import { beginLogin } from "@/server/passkeys";

export const POST = route(async () => Response.json(await beginLogin()));
