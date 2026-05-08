import { describe, expect, it, vi } from "vitest";
import { openBrowserBestEffort } from "../../src/cli/open-browser";

describe("openBrowserBestEffort", () => {
  it("uses `open` on macOS with a graphical environment", () => {
    const spawnDetached = vi.fn();
    const result = openBrowserBestEffort("http://localhost:51937/setup", {
      platform: "darwin",
      hasDisplay: true,
      isDockerContainer: false,
      spawnDetached,
    });

    expect(result).toEqual({ attempted: true, method: "open" });
    expect(spawnDetached).toHaveBeenCalledWith("open", [
      "http://localhost:51937/setup",
    ]);
  });

  it("uses `cmd /c start` on Windows", () => {
    const spawnDetached = vi.fn();
    const result = openBrowserBestEffort("http://localhost:51937/setup", {
      platform: "win32",
      hasDisplay: true,
      isDockerContainer: false,
      spawnDetached,
    });

    expect(result).toEqual({ attempted: true, method: "start" });
    expect(spawnDetached).toHaveBeenCalledWith("cmd", [
      "/c",
      "start",
      "",
      "http://localhost:51937/setup",
    ]);
  });

  it("uses `xdg-open` on Linux when DISPLAY is set and not in a container", () => {
    const spawnDetached = vi.fn();
    const result = openBrowserBestEffort("http://localhost:51937/setup", {
      platform: "linux",
      hasDisplay: true,
      isDockerContainer: false,
      spawnDetached,
    });

    expect(result).toEqual({ attempted: true, method: "xdg-open" });
    expect(spawnDetached).toHaveBeenCalledWith("xdg-open", [
      "http://localhost:51937/setup",
    ]);
  });

  it("skips on Linux without DISPLAY", () => {
    const spawnDetached = vi.fn();
    const result = openBrowserBestEffort("http://localhost:51937/setup", {
      platform: "linux",
      hasDisplay: false,
      isDockerContainer: false,
      spawnDetached,
    });

    expect(result).toEqual({ attempted: false, method: "skipped" });
    expect(spawnDetached).not.toHaveBeenCalled();
  });

  it("skips inside a Docker container even on macOS host platform string", () => {
    const spawnDetached = vi.fn();
    const result = openBrowserBestEffort("http://localhost:51937/setup", {
      platform: "linux",
      hasDisplay: true,
      isDockerContainer: true,
      spawnDetached,
    });

    expect(result).toEqual({ attempted: false, method: "skipped" });
    expect(spawnDetached).not.toHaveBeenCalled();
  });

  it("swallows errors from spawnDetached", () => {
    const spawnDetached = vi.fn(() => {
      throw new Error("ENOENT");
    });
    const result = openBrowserBestEffort("http://localhost:51937/setup", {
      platform: "darwin",
      hasDisplay: true,
      isDockerContainer: false,
      spawnDetached,
    });

    expect(result).toEqual({ attempted: false, method: "skipped" });
  });
});
