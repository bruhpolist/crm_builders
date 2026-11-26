import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";

export const target = Object.freeze({
  repo: "https://github.com/bruhpolist/crm_builders.git",
  branch: "main",
  project: "3d94b221-018e-4d4a-8e35-85a23ff7cf1e",
  environment: "54e1610d-4f86-438a-b511-60098359fbfe",
  service: "7a8a492c-a514-4afb-b18f-1dae29ecd994",
  url: "https://web-production-55196d41.up.railway.app",
});
const root = fileURLToPath(new URL("../", import.meta.url));
const execute = promisify(execFile);
const command = async (binary, args) =>
  (
    await execute(binary, args, {
      cwd: root,
      timeout: 120_000,
      maxBuffer: 16 * 1024 * 1024,
    })
  ).stdout;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const cli = ["--yes", "@railway/cli@5.75.0"];
const selectors = [
  "--project",
  target.project,
  "--environment",
  target.environment,
  "--service",
  target.service,
];

// Dependency injection lets tests verify the deployment flow without cloud mutations.
export async function deploy({
  dryRun = false,
  run = command,
  request = fetch,
  wait = sleep,
  log = console.log,
  timeoutMs = 20 * 60_000,
  pollMs = 8000,
} = {}) {
  const remote = await run("git", [
    "ls-remote",
    target.repo,
    `refs/heads/${target.branch}`,
  ]);
  const sha = remote.trim().split(/\s+/)[0];
  if (!/^[a-f0-9]{40}$/.test(sha))
    throw Error("Не удалось определить коммит GitHub main.");
  await run("npx", [...cli, "whoami"]);
  const service = JSON.parse(
    await run("npx", [...cli, "service", "status", ...selectors, "--json"]),
  );
  if (service.id !== target.service)
    throw Error("Не подтверждён доступ к нужному сервису Railway.");
  log(`GitHub main: ${sha}`);
  log(`Railway: crm-builders / production / web`);
  const redeploy = [
    ...cli,
    "service",
    "redeploy",
    ...selectors,
    "--commit",
    sha,
    "--yes",
    "--json",
  ];
  if (dryRun) {
    log("Проверка завершена. Деплой не запускался.");
    log(`npx ${redeploy.join(" ")}`);
    return { sha, dryRun: true };
  }
  const started = JSON.parse(await run("npx", redeploy));
  const deploymentId =
    started.deploymentId || started.id || started.deployment?.id;
  if (!deploymentId || typeof deploymentId !== "string") {
    throw Error(
      "Railway не вернул ID деплоя. Проверьте Deployments перед повторным запуском.",
    );
  }
  const dashboard = `https://railway.com/project/${target.project}/service/${target.service}?id=${deploymentId}`;
  log(`Деплой: ${dashboard}`);
  const deadline = Date.now() + timeoutMs;
  let previousStatus;
  while (Date.now() < deadline) {
    const deployments = JSON.parse(
      await run("npx", [
        ...cli,
        "deployment",
        "list",
        ...selectors,
        "--limit",
        "30",
        "--json",
      ]),
    );
    const deployment = deployments.find((d) => d.id === deploymentId);
    if (!deployment) {
      await wait(pollMs);
      continue;
    }
    if (deployment.status !== previousStatus) {
      log(`Статус: ${deployment.status}`);
      previousStatus = deployment.status;
    }
    if (
      [
        "FAILED",
        "CRASHED",
        "REMOVED",
        "SKIPPED",
        "CANCELED",
        "CANCELLED",
      ].includes(deployment.status)
    ) {
      throw Error(`Деплой ${deployment.status}. Логи: ${dashboard}`);
    }
    if (deployment.status === "SUCCESS") {
      if (deployment.meta?.commitHash !== sha)
        throw Error("Коммит деплоя не совпадает с выбранным GitHub main.");
      for (let attempt = 0; attempt < 10; attempt++) {
        try {
          const response = await request(`${target.url}/api/health`, {
            signal: AbortSignal.timeout(10_000),
          });
          if (response.ok && (await response.json()).status === "ok") {
            log(`Готово: ${target.url}`);
            return { sha, deploymentId, url: target.url };
          }
        } catch {
          /* Allow the public route to catch up with deployment readiness. */
        }
        await wait(3000);
      }
      throw Error(
        "Деплой успешен, но публичный /api/health не прошёл проверку. Проверьте домен и логи.",
      );
    }
    await wait(pollMs);
  }
  throw Error(
    `Истекло время ожидания. Деплой не отменён автоматически: ${dashboard}`,
  );
}

if (
  process.argv[1] &&
  fileURLToPath(import.meta.url) ===
    fileURLToPath(new URL(process.argv[1], "file:///"))
) {
  const args = process.argv.slice(2);
  if (args.some((arg) => !["--dry-run", "--help"].includes(arg))) {
    console.error("Неизвестный аргумент. Используйте --help.");
    process.exitCode = 1;
  } else if (args.includes("--help")) {
    console.log(
      "npm run deploy                 — развернуть GitHub main и дождаться healthcheck\nnpm run deploy -- --dry-run     — проверить доступ и показать команду без деплоя\nЛокальные файлы не загружаются. Коммиты/push и изменения IaC выполняются отдельно.",
    );
  } else {
    deploy({ dryRun: args.includes("--dry-run") }).catch((error) => {
      console.error(error.message);
      process.exitCode = 1;
    });
  }
}
