const VERSION = /^\d+\.\d+\.\d+$/;

function fail(message) {
  console.error(`::error::${message}`);
  process.exit(1);
}

function flag(name) {
  const value = process.env[name];
  if (value !== "true" && value !== "false") fail(`${name} must be true or false, not ${JSON.stringify(value)}`);
  return value === "true";
}

function version(name) {
  const value = process.env[name];
  if (!VERSION.test(value ?? "")) fail(`${name} must be a version like 1.2.3, not ${JSON.stringify(value)}`);
  return value;
}

function newer(a, b) {
  const [x, y] = [a, b].map((v) => v.split(".").map(Number));
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}

const packageVersion = version("PACKAGE_VERSION");
const packageOnNpm = flag("PACKAGE_ON_NPM");
const versionOnNpm = flag("VERSION_ON_NPM");
const tagAtHead = flag("TAG_AT_HEAD");
const bundled = version("BUNDLED_ICONS");
const latest = version("LATEST_ICONS");
const updateAvailable = newer(latest, bundled);

function decide() {
  if (!packageOnNpm) {
    console.error("::notice::The package is not on npm yet; publish the first release by hand");
    return "none";
  }
  if (!versionOnNpm && tagAtHead) {
    console.error(`v${packageVersion} is tagged at HEAD but not on npm; publishing it`);
    return "publish";
  }
  if (versionOnNpm && tagAtHead) {
    console.error(updateAvailable ? `Updating icons from ${bundled} to ${latest}` : `Icons ${bundled} are current`);
    return updateAvailable ? "update" : "none";
  }
  if (updateAvailable) {
    fail(`Icons ${latest} are out, but main has unreleased commits; release them by hand so icon updates can continue`);
  }
  console.error(`Icons ${bundled} are current; main has unreleased commits`);
  return "none";
}

console.log(`action=${decide()}`);
