import { readFileSync } from "node:fs";
import { expect, test, type Browser, type Page } from "@playwright/test";

/**
 * The internal system end to end (SISTEMA-INTERNO.md, phase 8), as a desk and
 * as a client, on DEMO E2E accounts created by e2e/data.mjs:
 * time clock → client file → measurement → routine → payment → class with one
 * spot → client: routine + PDF, progress, receipt upload, capacity limit,
 * booking and cancelling → receipt approval → payroll run and CSV → clock out.
 *
 * Not covered: the invitation email (needs SMTP); the client account is created
 * already linked, as the invitation would leave it.
 */

type Accounts = {
  password: string;
  pin: string;
  deskEmail: string;
  clientEmail: string;
  staffName: string;
  clientId: string;
};

const acc = (): Accounts => JSON.parse(readFileSync("e2e/.data/accounts.json", "utf8"));

/**
 * A class 3–4 hours from now (on the hour), Costa Rica time: inside the
 * 24-hour booking window and past the 2-hour cancel cutoff.
 */
function soonCR(): { day: string; start: string; end: string } {
  // Costa Rica is UTC-6 all year.
  const t = new Date(Date.now() - 6 * 3_600_000 + 4 * 3_600_000);
  const h = t.getUTCHours();
  const pad = (n: number) => String(n).padStart(2, "0");
  // The form offers 5:00 to 22:00; Sundays are skipped, the club is usually closed.
  if (h < 5 || h > 21 || t.getUTCDay() === 0) {
    if (h > 21) t.setUTCDate(t.getUTCDate() + 1);
    if (t.getUTCDay() === 0) t.setUTCDate(t.getUTCDate() + 1);
    return { day: t.toISOString().slice(0, 10), start: "10:00", end: "11:00" };
  }
  return { day: t.toISOString().slice(0, 10), start: `${pad(h)}:00`, end: `${pad(h + 1)}:00` };
}

async function signIn(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Correo electrónico").fill(email);
  await page.getByLabel("Contraseña").fill(password);
  await page.getByRole("button", { name: /entrar|ingresar|iniciar/i }).first().click();
}

async function unlock(page: Page, a: Accounts) {
  await page.goto("/bloqueo");
  await page.getByRole("button", { name: new RegExp(`^${a.staffName}`) }).click();
  await page.keyboard.type(a.pin);
  await page.waitForURL(/\/escritorio$/);
}

async function clock(page: Page, button: "Marcar entrada" | "Marcar salida", expected: RegExp) {
  await page.goto("/escritorio");
  await page.getByRole("region", { name: "Tu jornada" }).getByRole("button", { name: button }).click();
  await expect(page.getByRole("region", { name: "Tu jornada" }).getByRole("status")).toContainText(expected);
}

test.describe.serial("sistema interno", () => {
  let a: Accounts;
  let desk: Page;
  let client: Page;
  let classUrl = "";
  const { day, start, end } = soonCR();

  test.beforeAll(async ({ browser }: { browser: Browser }) => {
    a = acc();
    desk = await (await browser.newContext()).newPage();
    client = await (await browser.newContext()).newPage();
    desk.on("dialog", (d) => d.accept());
    client.on("dialog", (d) => d.accept());
  });

  test("escritorio: login, desbloquear con PIN y marcar entrada", async () => {
    await signIn(desk, a.deskEmail, a.password);
    await desk.waitForURL(/bloqueo|escritorio/);
    await unlock(desk, a);
    await expect(desk.getByRole("heading", { level: 1 })).toContainText("Hola");
    await clock(desk, "Marcar entrada", /Entrada marcada a las/);
  });

  test("expediente: registrar una medición", async () => {
    await desk.goto(`/escritorio/clientes/${a.clientId}?tab=mediciones&nueva=1`);
    await desk.getByLabel("Estatura (cm) *").fill("165");
    await desk.getByLabel("Peso (kg) *").fill("62");
    await desk.getByLabel("Músculo (kg)").fill("25");
    await desk.getByLabel("Grasa (kg)").fill("16");
    await desk.getByLabel("Agua (%)").fill("55");
    await desk.getByLabel("Cintura (cm)").fill("72");
    await desk.getByLabel("Cadera (cm)").fill("98");
    await desk.getByRole("button", { name: "Guardar medición" }).click();
    await desk.waitForURL((u) => !u.search.includes("nueva=1"));
    await expect(desk.getByText("Registrar la primera medición")).toHaveCount(0);
  });

  test("expediente: armar y asignar una rutina de 2 días", async () => {
    await desk.goto(`/escritorio/clientes/${a.clientId}?tab=rutina`);
    await desk.getByRole("button", { name: "Nueva rutina" }).click();
    await desk.waitForURL(/\/rutina\/[0-9a-f-]{36}$/);
    await desk.getByText("Datos de la rutina").click();
    await desk.getByLabel("Nombre", { exact: true }).fill("DEMO E2E Rutina");
    await desk.getByLabel("Nombre", { exact: true }).press("Enter");
    await expect(desk.getByText("Guardando…")).toBeHidden();
    for (const day of ["Día 1", "Día 2"]) {
      await desk.getByRole("button", { name: "Agregar día" }).click();
      const section = desk.locator("section").filter({ has: desk.getByRole("heading", { name: day, exact: true }) });
      await section.getByRole("button", { name: "Agregar bloque" }).click();
      await desk.getByRole("menuitem", { name: "Principal" }).click();
      await expect(section.getByRole("heading", { name: "Principal", exact: true })).toBeVisible();
    }
    await desk.getByRole("button", { name: "Agregar video" }).first().click();
    const dialog = desk.getByRole("dialog");
    await dialog.getByRole("searchbox", { name: "Buscar ejercicio" }).fill("Bench press");
    await dialog
      .getByRole("listitem")
      .filter({ has: desk.getByText("Bench press (Barra)", { exact: true }) })
      .getByRole("button", { name: "Agregar" })
      .click();
    await expect(desk.getByText(/agregado al bloque/)).toBeVisible();
    await dialog.getByRole("button", { name: "Listo" }).click();
    await desk.goto(`/escritorio/clientes/${a.clientId}?tab=rutina`);
    await expect(desk.getByRole("heading", { name: "DEMO E2E Rutina" })).toBeVisible();
    await expect(desk.getByText(/^2 días/)).toBeVisible();
  });

  test("membresía: pago en efectivo", async () => {
    await desk.goto(`/escritorio/clientes/${a.clientId}?tab=pagos`);
    const assign = desk.getByRole("button", { name: "Asignar plan" });
    if (await assign.isVisible()) {
      await assign.click();
      await desk.getByRole("dialog", { name: "Asignar plan" }).getByRole("button", { name: "Asignar plan" }).click();
      await expect(desk.getByRole("button", { name: "Cambiar plan" })).toBeVisible();
    }
    await desk.getByRole("button", { name: "Pago en efectivo" }).click();
    await desk.getByRole("dialog", { name: "Pago en efectivo" }).getByRole("button", { name: "Registrar pago" }).click();
    await expect(desk.getByText("Pago en efectivo registrado.")).toBeVisible();
    await desk.getByRole("heading", { name: /^Pagos/ }).click();
    await expect(desk.locator("details").filter({ has: desk.getByRole("heading", { name: /^Pagos/ }) })).toContainText(/₡\d+\.\d{3}/);
  });

  test("cliente nuevo con patologías y lesiones; rutina desde Ejercicios", async () => {
    await desk.goto("/escritorio/clientes/nuevo");
    await desk.getByLabel("Nombre completo *").fill("DEMO E2E Nuevo");
    await desk.getByLabel("Patologías y enfermedades").fill("DEMO hipertensión controlada");
    await desk.getByLabel("Lesiones", { exact: true }).fill("DEMO esguince de tobillo 2024");
    await desk.getByRole("button", { name: "Crear cliente" }).click();
    await desk.waitForURL(/tab=historia/);
    await expect(desk.locator("main")).toContainText("Última versión");
    await expect(desk.getByLabel("Patologías y enfermedades")).toHaveValue("DEMO hipertensión controlada");

    await desk.goto("/escritorio/ejercicios");
    const count = desk.getByText(/^\d+ de \d+ ejercicios/);
    const all = await count.textContent();
    await desk.getByRole("group", { name: "Músculo principal" }).getByRole("button", { name: "Pecho" }).click();
    await expect(count).not.toHaveText(all ?? "");
    await desk.screenshot({ path: "test-results/biblioteca-pecho.png" });
    await desk.getByRole("link", { name: "Rutina para un cliente" }).click();
    await desk.getByLabel("Buscar cliente").fill("DEMO E2E Nuevo");
    await desk.getByRole("link", { name: /DEMO E2E Nuevo/ }).click();
    await desk.waitForURL(/tab=rutina/);
    await expect(desk.getByRole("button", { name: "Nueva rutina" })).toBeVisible();
  });

  test("salones: clase de un solo cupo y lo ocupa otro cliente", async () => {
    await desk.goto("/escritorio/salones");
    await desk.getByRole("link", { name: /^DEMO E2E Sala/ }).first().click();
    await desk.waitForURL(/\/escritorio\/salones\/[0-9a-f-]+/);
    await desk.goto(`${desk.url().split("?")[0]}?dia=${day}`);
    await desk.getByRole("button", { name: "+ Clase de una sola vez" }).click();
    await desk.getByLabel("Disciplina", { exact: true }).selectOption({ label: "Yoga" });
    await desk.getByLabel("Empieza", { exact: true }).selectOption(start);
    await desk.getByLabel("Termina", { exact: true }).selectOption(end);
    await desk.getByRole("button", { name: "Cambiar el cupo de esta clase" }).click();
    await desk.getByLabel("Cupo", { exact: true }).fill("1");
    await desk.getByRole("button", { name: "Agregar clase" }).click();
    await expect(desk.getByText("Clase agregada.")).toBeVisible();
    await desk.reload();
    await desk.getByRole("link", { name: /Yoga/ }).first().click();
    await desk.waitForURL(/\/escritorio\/salones\/clase\//);
    classUrl = desk.url();
    await desk.getByLabel("Reservar para un cliente").fill("DEMO E2E Otro");
    await desk.getByRole("button", { name: "Reservar" }).first().click();
    await expect(desk.getByText("1 / 1 reservas")).toBeVisible();
  });

  test("cliente: rutina, PDF y progreso", async () => {
    await signIn(client, a.clientEmail, a.password);
    await client.waitForURL(/\/portal/);
    await client.goto("/portal/rutina");
    await expect(client.getByRole("heading", { level: 1 })).toHaveText("DEMO E2E Rutina");
    await client.getByRole("link", { name: "Descargar PDF" }).click();
    await client.waitForURL(/\/imprimir\/rutina\//);
    await expect(client.getByRole("button", { name: "Imprimir o guardar PDF" })).toBeVisible();
    await expect(client.getByText("Bench press", { exact: false }).first()).toBeVisible();
    await client.goto("/portal/progreso");
    await expect(client.getByText("Todavía no hay mediciones")).toHaveCount(0);
    await expect(client.locator("main svg").first()).toBeVisible();
  });

  test("cliente: sube un comprobante", async () => {
    await client.goto("/portal/pagos");
    // 1×1 PNG
    const png = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
      "base64",
    );
    await client.locator('input[type="file"]').setInputFiles({ name: "sinpe.png", mimeType: "image/png", buffer: png });
    await client.getByLabel("Referencia (opcional)").fill("DEMO E2E");
    await client.getByRole("button", { name: "Enviar comprobante" }).click();
    await expect(client.getByRole("heading", { name: "Comprobantes" }).locator("..")).toContainText(/pendiente|revisi/i);
  });

  test("cliente: clase llena, el escritorio libera el cupo, reserva y cancela", async () => {
    // The class is in the week's calendar and opens its own page.
    await client.goto(`/portal/clases?semana=${day}`);
    const classId = classUrl.split("/").pop()!;
    const classPage = `/portal/clases/clase/${classId}`;
    await expect(client.locator(`a[href="${classPage}"]`)).toHaveCount(1);
    await client.goto(classPage);
    await expect(client.getByText("Llena.")).toBeVisible();
    await expect(client.getByRole("button", { name: "Reservar Yoga" })).toHaveCount(0);

    await desk.goto(classUrl);
    await desk.getByRole("button", { name: "Cancelar" }).first().click();
    await expect(desk.getByText("0 / 1 reservas")).toBeVisible();

    await client.goto(classPage);
    await client.getByRole("button", { name: "Reservar Yoga" }).click();
    await expect(client.getByText("Tenés tu espacio.")).toBeVisible();
    await client.goto("/portal/clases");
    await expect(client.getByRole("heading", { name: "Mis reservas" }).locator("..")).toContainText("Yoga");
    await client.goto(classPage);
    await client.getByRole("button", { name: "Cancelar" }).click();
    await expect(client.getByText("Tenés tu espacio.")).toHaveCount(0);
  });

  test("cliente: no entra al escritorio ni a la planilla", async () => {
    await client.goto("/escritorio/planilla");
    await expect(client).toHaveURL(/\/portal/);
  });

  test("rutina por bloques: el escritorio la arma y el cliente la ve", async () => {
    await desk.goto(`/escritorio/clientes/${a.clientId}?tab=rutina`);
    await desk.getByRole("button", { name: "Nueva rutina" }).click();
    await desk.waitForURL(/\/rutina\/[0-9a-f-]{36}$/);
    await desk.getByText("Datos de la rutina").click();
    await desk.getByLabel("Nombre", { exact: true }).fill("DEMO E2E Bloques");
    await desk.getByLabel("Nombre", { exact: true }).press("Enter");
    await expect(desk.getByText("Guardando…")).toBeHidden();

    await desk.getByRole("button", { name: "Agregar día" }).click();
    // One click opens the types, one click on a type creates the block.
    await desk.getByRole("button", { name: "Agregar bloque" }).click();
    await desk.getByRole("menuitem", { name: "Calentamiento" }).click();
    const text = desk.getByLabel("Contenido del bloque Calentamiento");
    await text.fill("DEMO 3 rondas: 10 sentadillas / 30 s plancha");
    await text.blur();
    await expect(desk.getByRole("button", { name: "Agregar video" })).toBeEnabled();

    await desk.getByRole("button", { name: "Agregar video" }).click();
    const dialog = desk.getByRole("dialog");
    await dialog.getByRole("searchbox", { name: "Buscar ejercicio" }).fill("Bench press");
    // The gym's own "Bench press (Barra)" has a video; most imported exercises don't.
    await dialog
      .getByRole("listitem")
      .filter({ has: desk.getByText("Bench press (Barra)", { exact: true }) })
      .getByRole("button", { name: "Agregar" })
      .click();
    await expect(desk.getByText(/agregado al bloque/)).toBeVisible();
    await dialog.getByRole("button", { name: "Listo" }).click();
    await expect(desk.getByRole("button", { name: /Quitar .* del bloque/ })).toHaveCount(1);
    // Sets on the pinned exercise feed the Excel's weekly volume check.
    const sets = desk.getByLabel("Series de Bench press (Barra)");
    await sets.fill("4");
    await sets.blur();
    const reps = desk.getByLabel("Repeticiones de Bench press (Barra)");
    await reps.fill("10");
    await reps.blur();
    await expect(desk.getByText("11 por ajustar")).toBeVisible();
    await desk.getByText("Volumen semanal").click();
    await expect(desk.getByRole("meter", { name: "Pectoral: 4 series" })).toBeVisible();
    await desk.reload();
    await expect(desk.getByLabel("Contenido del bloque Calentamiento")).toHaveValue("DEMO 3 rondas: 10 sentadillas / 30 s plancha");

    await client.goto("/portal/rutina");
    await expect(client.getByRole("heading", { level: 1 })).toHaveText("DEMO E2E Bloques");
    await expect(client.getByText("DEMO 3 rondas: 10 sentadillas / 30 s plancha")).toBeVisible();
    await expect(client.getByText("4 × 10")).toBeVisible();
    await client.getByRole("button", { name: "Bench press (Barra)" }).click();
    await expect(client.locator("iframe, video").first()).toBeVisible();
  });

  test("plantilla: vive sola y se asigna a un cliente", async () => {
    await desk.goto("/escritorio/ejercicios/plantillas/nueva");
    await desk.getByLabel("Nombre de la plantilla").fill("DEMO E2E Plantilla");
    await desk.getByRole("button", { name: "Crear plantilla" }).click();
    await desk.waitForURL(/\/plantillas\/[0-9a-f-]{36}$/);
    await desk.getByRole("button", { name: "Agregar día" }).click();
    await desk.getByRole("button", { name: "Agregar bloque" }).click();
    await desk.getByRole("menuitem", { name: "AMRAP" }).click();
    await expect(desk.getByRole("heading", { name: "AMRAP", exact: true })).toBeVisible();

    await desk.getByRole("link", { name: "Asignar a un cliente" }).click();
    await desk.getByLabel("Buscar cliente").fill("DEMO E2E Cliente");
    await desk.getByRole("link", { name: /DEMO E2E Cliente/ }).click();
    await expect(desk.getByText("Reemplaza a")).toBeVisible();
    await desk.getByRole("button", { name: "Asignar" }).click();
    await desk.waitForURL(new RegExp(`/escritorio/clientes/${a.clientId}/rutina/[0-9a-f-]{36}$`));
    await desk.getByText("Datos de la rutina").click();
    await expect(desk.getByLabel("Nombre", { exact: true })).toHaveValue("DEMO E2E Plantilla");
    await expect(desk.getByRole("heading", { name: "AMRAP", exact: true })).toBeVisible();
  });

  test("expediente: cambiar el correo de un cliente con acceso al portal", async () => {
    const perfil = `/escritorio/clientes/${a.clientId}`;
    for (const email of ["e2e-cliente-2@ticofit.test", a.clientEmail]) {
      await desk.goto(perfil);
      await desk.getByLabel("Correo").fill(email);
      await desk.getByRole("button", { name: "Guardar perfil" }).click();
      await expect(desk.getByText("Perfil guardado.")).toBeVisible();
      await desk.goto(perfil);
      await expect(desk.getByLabel("Correo")).toHaveValue(email);
    }
  });

  test("escritorio: aprobar el comprobante", async () => {
    await desk.goto("/escritorio/comprobantes");
    await expect(desk.getByText("DEMO E2E Cliente").first()).toBeVisible();
    await desk.getByRole("button", { name: "Aprobar", exact: true }).first().click();
    await expect(desk.getByText("No hay comprobantes por revisar.")).toBeVisible();
  });

  test("vacaciones: saldo inicial, agregar, traslape y borrar", async () => {
    const day = (n: number) => new Date(Date.parse(new Date().toLocaleDateString("en-CA", { timeZone: "America/Costa_Rica" })) + n * 86_400_000).toISOString().slice(0, 10);
    await desk.goto("/escritorio/planilla?tab=vacaciones");
    const row = desk.getByRole("listitem").filter({ hasText: a.staffName }).first();
    await row.getByRole("button", { name: `Vacaciones de ${a.staffName}` }).click();
    await row.getByLabel("Días disponibles").fill("8,5");
    await row.getByRole("button", { name: "Guardar saldo" }).click();
    await expect(row.getByText(/8,5 días al/)).toBeVisible();
    const add = async (from: number, to: number) => {
      await row.getByLabel("Desde").fill(day(from));
      await row.getByLabel("Hasta").fill(day(to));
      await row.getByRole("button", { name: "Agregar" }).click();
    };
    await add(10, 12);
    await expect(row.getByText("5,5 días")).toBeVisible();
    await add(12, 14);
    await expect(desk.getByText("Ya tiene vacaciones en esos días.")).toBeVisible();
    await row.getByRole("button", { name: /^Borrar vacaciones/ }).click();
    await row.getByRole("button", { name: "Sí, borrar" }).click();
    await expect(row.getByText("Sin vacaciones todavía.")).toBeVisible();
  });

  test("planilla: datos de pago, planilla aprobada y pagada, CSV", async () => {
    await desk.goto("/escritorio/planilla?tab=personas");
    const row = desk.getByRole("listitem").filter({ hasText: a.staffName });
    await row.getByRole("button", { name: "Editar" }).click();
    await row.getByLabel("Puesto").fill("DEMO");
    await row.getByLabel("Salario mensual (₡)").fill("1.000");
    await row.getByRole("button", { name: "Guardar datos de planilla" }).click();
    await expect(desk.getByText("Datos de planilla guardados.")).toBeVisible();

    await desk.goto("/escritorio/planilla");
    await desk.getByRole("button", { name: /quincena de .*Sin hacer/ }).first().click();
    await desk.waitForURL(/\/escritorio\/planilla\/[0-9a-f-]+$/);
    await desk.getByRole("link", { name: new RegExp(a.staffName) }).click();
    await expect(desk.getByRole("heading", { name: "Marcas" })).toBeVisible();
    // ₡1.000 a month: 500 the half, plus 100 → 600 gross; 58,98 CCSS + 6 Banco Popular → 535,02 net.
    await desk.getByLabel("Extra (₡)").fill("100");
    await desk.getByLabel("Extra (₡)").blur();
    await expect(desk.getByText("Ajuste guardado.")).toBeVisible();
    await expect(desk.getByText(/535,02/)).toBeVisible();
    const slip = await desk.getByRole("link", { name: `Comprobante de ${a.staffName}` }).getAttribute("href");
    const slipPage = await desk.context().newPage();
    await slipPage.goto(slip!);
    await expect(slipPage.getByText(/535,02/)).toBeVisible();
    await slipPage.close();
    await desk.getByRole("link", { name: /← .*quincena de/ }).click();
    await desk.getByRole("button", { name: "Aprobar" }).click();
    await desk.getByRole("button", { name: "Sí, aprobar" }).click();
    await expect(desk.getByText(/Aprobada/).first()).toBeVisible();
    await desk.getByRole("button", { name: "Marcar pagada" }).click();
    await desk.getByRole("button", { name: "Sí, marcar pagada" }).click();
    await expect(desk.getByText(/Pagada/).first()).toBeVisible();

    const href = await desk.getByRole("link", { name: "Descargar CSV" }).getAttribute("href");
    const res = await desk.request.get(href!);
    expect(res.status()).toBe(200);
    expect(await res.text()).toContain(a.staffName);
  });

  test("escritorio: marcar salida y bloquear", async () => {
    await clock(desk, "Marcar salida", /No has marcado entrada/);
    await desk.getByRole("button", { name: "Bloquear" }).first().click();
    await desk.waitForURL(/\/bloqueo/);
    await expect(desk.getByRole("button", { name: "Marcar entrada o salida" })).toHaveCount(0);
  });
});
