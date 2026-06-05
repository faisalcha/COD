type Template = string;
export async function sendWhatsApp(phone: string, template: Template, vars: Record<string, string>) {
  if (process.env.BSP_MOCK !== "false") {
    console.log(`[BSP:mock] -> ${phone} | ${template} | ${JSON.stringify(vars)}`);
    return { ok: true };
  }
  const res = await fetch(`${process.env.BSP_BASE_URL}/messages`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.BSP_API_KEY}` },
    body: JSON.stringify({ to: phone, template, components: vars }),
  });
  return { ok: res.ok };
}
