// Bundle worker modules privately. No tracker asset is published on the public file surface.
import {composePortfolioWorker} from '../staging/compose-portfolio-worker.mjs';
import publicWorker from 'release-public-artifact';
import tracker from 'release-private-artifact';
import signInHTML from '../sign-in.html';
import verifiedHTML from './verified.html';
import signInScript from 'release-text:../sign-in.mjs';
import passkeyBrowser from 'release-text:../portfolio-passkey-browser.mjs';
import tapShortcut from 'release-text:../../../src/tapShortcut.mjs';
import shortcutSettings from 'release-text:./private-shortcut-settings.mjs';
export default composePortfolioWorker({publicWorker,assets:{...tracker,signInHTML,verifiedHTML,signInScript,passkeyBrowser,tapShortcut,shortcutSettings}});
