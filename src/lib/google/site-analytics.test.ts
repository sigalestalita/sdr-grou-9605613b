import { describe, expect, it } from "vitest";
import { slugDoBlog } from "./site-analytics.server";

describe("slugDoBlog", () => {
  it("pega o post e ignora listagens", () => {
    expect(slugDoBlog("/blog/como-delegar-tarefas/")).toBe("como-delegar-tarefas");
    expect(slugDoBlog("/blog/como-delegar-tarefas")).toBe("como-delegar-tarefas");
    expect(slugDoBlog("/blog/")).toBeNull();
    expect(slugDoBlog("/blog/categoria/lideranca/")).toBeNull();
    expect(slugDoBlog("/blog/admin/")).toBeNull();
    expect(slugDoBlog("/contato/")).toBeNull();
  });
});
