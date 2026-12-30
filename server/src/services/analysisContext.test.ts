import { describe, expect, it } from "vitest";
import { isSensitivePath } from "./analysisContext.ts";

describe("isSensitivePath", () => {
  it("blocks common secret, env, and private key file paths", () => {
    expect(isSensitivePath(".env")).toBe(true);
    expect(isSensitivePath("server/.env.production")).toBe(true);
    expect(isSensitivePath("certs/private.pem")).toBe(true);
    expect(isSensitivePath("keys/server.key")).toBe(true);
    expect(isSensitivePath("config/credentials.json")).toBe(true);
    expect(isSensitivePath(".ssh/id_rsa")).toBe(true);
    expect(isSensitivePath(".npmrc")).toBe(true);
  });

  it("allows normal source files", () => {
    expect(isSensitivePath("src/services/verify.ts")).toBe(false);
    expect(isSensitivePath("README.md")).toBe(false);
    expect(isSensitivePath("backend/connectors/jira.py")).toBe(false);
  });
});
