import {readFileSync,writeFileSync} from 'node:fs';
const source=readFileSync('frontend/src/shared/styles/site.css','utf8').replace(':root {',':scope {');
writeFileSync('frontend/src/shared/styles/original.css','/* Service-only pages; original UI has no global overrides. */\n@scope (.service-extension) {\n'+source+'\n}\n');
