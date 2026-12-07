import { type NextRequest, NextResponse } from "next/server";
import { passwordOk } from "@/lib/auth";
import { saveAvatar, storageReady } from "@/lib/settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = 4 * 1024 * 1024;

/** multipart form: password, image (JPEG, already shrunk by the browser). */
export async function POST(request: NextRequest) {
  const form = await request.formData().catch(() => null);
  if (!form || !passwordOk(form.get("password"))) {
    return NextResponse.json({ error: "Wrong password" }, { status: 401 });
  }
  if (!storageReady()) {
    return NextResponse.json(
      { error: "Storage isn't connected yet, so the photo can't be saved." },
      { status: 400 },
    );
  }
  const file = form.get("image");
  if (!(file instanceof Blob) || file.size === 0) {
    return NextResponse.json({ error: "No photo received" }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ error: "That photo is too big" }, { status: 413 });
  }
  const imageUrl = await saveAvatar(file);
  return NextResponse.json({ imageUrl });
}
