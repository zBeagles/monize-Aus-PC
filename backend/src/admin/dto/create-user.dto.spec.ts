import { validate } from "class-validator";
import { plainToInstance } from "class-transformer";
import { CreateUserDto } from "./create-user.dto";

const fields = async (body: object) =>
  (await validate(plainToInstance(CreateUserDto, body))).map((e) => e.property);

describe("CreateUserDto", () => {
  it("accepts a username alone, with no email or password", async () => {
    expect(await fields({ username: "jane", passwordless: true })).toEqual([]);
  });

  it("treats a blank email as absent", async () => {
    expect(await fields({ username: "jane", email: "" })).toEqual([]);
  });

  it("still accepts the older email-only request", async () => {
    expect(await fields({ email: "jane@example.com" })).toEqual([]);
  });

  it("refuses a request with neither username nor email", async () => {
    expect(await fields({ passwordless: true })).toContain("username");
  });

  it("refuses a username with characters a sign-in name cannot hold", async () => {
    expect(await fields({ username: "jane doe" })).toContain("username");
  });

  it("refuses a malformed email even when a username is given", async () => {
    expect(await fields({ username: "jane", email: "not-an-email" })).toContain(
      "email",
    );
  });
});
