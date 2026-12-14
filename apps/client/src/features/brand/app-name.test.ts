import { describe, expect, it } from "vitest";
import i18n from "i18next";
import { APP_NAME, appNamePostProcessor, withAppName } from "./app-name";

describe("withAppName", () => {
  it("renames the product in a sentence of any language", () => {
    expect(withAppName("Connect GitHub to Docmost")).toBe(
      `Connect GitHub to ${APP_NAME}`,
    );
    expect(withAppName("ИИ доступен в платных версиях Docmost.")).toBe(
      `ИИ доступен в платных версиях ${APP_NAME}.`,
    );
  });

  it("leaves links and other words alone", () => {
    expect(withAppName("https://docmost.com/docs")).toBe(
      "https://docmost.com/docs",
    );
    expect(withAppName("DocmostBot")).toBe("DocmostBot");
  });
});

describe("appNamePostProcessor", () => {
  it("renames the product in what t() returns", async () => {
    const instance = i18n.createInstance();
    await instance.use(appNamePostProcessor).init({
      lng: "en-US",
      postProcess: ["appName"],
      resources: {
        "en-US": { translation: { invite: "{{name}} invited you to Docmost" } },
      },
    });
    expect(instance.t("invite", { name: "Ann" })).toBe(
      `Ann invited you to ${APP_NAME}`,
    );
  });
});
