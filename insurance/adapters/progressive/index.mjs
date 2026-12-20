import { argv } from 'node:process';
import { buildAdapterMetadata, loadProfile } from './config.mjs';
import { withBrowserSession } from './browser.mjs';
import { runProgressiveQuoteFlow } from './quote-flow.mjs';
import { retryWithSelfHeal } from './self-heal.mjs';

export const metadata = buildAdapterMetadata();

function parseArgs(inputArgs) {
  const args = { _: [] };
  for (let i = 0; i < inputArgs.length; i += 1) {
    const token = inputArgs[i];
    if (!token.startsWith('--')) {
      args._.push(token);
      continue;
    }

    const key = token.slice(2);
    const next = inputArgs[i + 1];
    if (!next || next.startsWith('--')) {
      args[key] = true;
      continue;
    }

    args[key] = next;
    i += 1;
  }
  return args;
}

export async function quoteWithProgressive(options = {}) {
  const {
    vin,
    profilePath,
    annualPremiumEstimate,
    headless = true
  } = options;

  if (!vin || typeof vin !== 'string') {
    throw new Error('Progressive adapter needs --vin <17-char-vin>.');
  }

  const { profile } = await loadProfile(profilePath);

  const quote = await withBrowserSession({ headless }, ({ page }) => retryWithSelfHeal(
    async () => runProgressiveQuoteFlow({
      page,
      profile,
      vin,
      annualPremiumEstimate
    }),
    { maxAttempts: 2, waitMs: 400 }
  ));

  return quote;
}

export async function runCli(inputArgs = argv.slice(2)) {
  const args = parseArgs(inputArgs);

  if (args.help || !args.vin) {
    console.log(`Progressive adapter\n\nUsage:\n  node insurance/adapters/progressive/index.mjs --vin <VIN> [--profile <path>] [--annual-premium-estimate <number>] [--headed]\n`);
    return { exitCode: args.help ? 0 : 1 };
  }

  const quote = await quoteWithProgressive({
    vin: args.vin,
    profilePath: args.profile,
    annualPremiumEstimate: args['annual-premium-estimate'],
    headless: !args.headed
  });

  console.log(JSON.stringify({ metadata, quote }, null, 2));
  return { exitCode: 0, quote };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runCli().catch((error) => {
    console.error(error.message || error);
    process.exitCode = 1;
  });
}
