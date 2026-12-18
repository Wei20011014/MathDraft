import React from 'react';
import ReactDOM from 'react-dom/client';
import { MathfieldElement } from 'mathlive';
import 'mathlive/fonts.css';
import App from './App';
import { getLanguage, localeByLanguage, t } from './lib/i18n';
import { openLocalAccount } from './localAccount';
import './styles.css';
import './components/math-workspace.css';

// Bundle the font CSS with the app, including in the portable offline HTML.
MathfieldElement.fontsDirectory = null;
MathfieldElement.soundsDirectory = null;
document.documentElement.lang = localeByLanguage[getLanguage()];
MathfieldElement.locale = getLanguage() === 'zh' ? 'zh-cn' : getLanguage();

const root = ReactDOM.createRoot(document.getElementById('root')!);
openLocalAccount().then(account => {
  root.render(<React.StrictMode><App account={account} /></React.StrictMode>);
}).catch(() => {
  root.render(<main className="account-unavailable">
    <p>{t('无法解锁本机草稿，请检查墨算本机服务后重新登录。', 'Could not unlock drafts. Check the local MathDraft service and sign in again.', 'Entwürfe konnten nicht entsperrt werden. Prüfen Sie den lokalen MathDraft-Dienst und melden Sie sich erneut an.')}</p>
    <a href="/login">{t('返回登录页', 'Back to sign in', 'Zur Anmeldung')}</a>
  </main>);
});
