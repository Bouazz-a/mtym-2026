import type { AuthUser } from "@/types";
import { NAV, isNavMenu, navFor, navPages } from "./navigation";

const user = (role: "admin" | "jury", isJuror = false) =>
  ({ id: "u", email: "u@demo.test", firstName: "U", lastName: "Ser", role, isJuror }) as AuthUser;

describe("navFor", () => {
  it("keeps today's menus before the finale", () => {
    expect(navFor(user("admin"), false)).toEqual(NAV.admin);
  });

  it("files the qualifiers under « Archives » once the finale has started", () => {
    const entries = navFor(user("admin"), true);
    const archives = entries.filter(isNavMenu).find((m) => m.label === "Archives");
    expect(archives?.sections).toEqual([
      {
        title: "Qualifications 2026",
        items: [
          expect.objectContaining({ to: "/archives/tournoi", label: "Tirage des poules" }),
          expect.objectContaining({ to: "/archives/jury", label: "Jury" }),
          expect.objectContaining({ to: "/archives/notes", label: "Notes" }),
          expect.objectContaining({ to: "/archives/resultats", label: "Résultats et classements" }),
        ],
      },
    ]);
  });

  it("offers the finale's Notes and Résultats outside the archive", () => {
    const outside = navFor(user("admin"), true).filter((e) => !(isNavMenu(e) && e.label === "Archives"));
    const pages = navPages(outside);
    expect(pages.find((p) => p.to === "/notes")?.description).toMatch(/finale/);
    expect(pages.find((p) => p.to === "/resultats")?.description).toMatch(/finale/);
    expect(pages.map((p) => p.to)).toContain("/tournoi");
    expect(navPages(outside).find((p) => p.to === "/tournoi")?.label).toBe("Tirage des deux tours");
  });

  it.each([false, true])("omits personal reports from both jury menus (finale started: %s)", (started) => {
    const jury = navPages(navFor(user("jury"), started)).map((page) => page.to);
    const adminJuror = navPages(navFor(user("admin", true), started)).map((page) => page.to);
    expect(jury).toContain("/");
    expect(adminJuror).toEqual(expect.arrayContaining(["/mon-planning", "/entrainement", "/rapports"]));
    expect([...jury, ...adminJuror]).not.toContain("/mes-rapports");
  });
});
