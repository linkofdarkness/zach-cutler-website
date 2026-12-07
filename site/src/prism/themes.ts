import type {PrismTheme} from 'prism-react-renderer';

// "Signal, after hours" code themes: warm paper/ink grounds with the
// chartreuse signal for keywords. Every token colour clears 4.5:1 on its ground.

export const afterHoursLight: PrismTheme = {
  plain: {color: '#1C1A16', backgroundColor: '#FBF8F2'},
  styles: [
    {types: ['comment', 'prolog', 'doctype', 'cdata'], style: {color: '#6A6358', fontStyle: 'italic'}},
    {types: ['keyword', 'operator-keyword', 'atrule', 'important', 'selector'], style: {color: '#45700D'}},
    {types: ['string', 'char', 'attr-value', 'regex', 'inserted'], style: {color: '#A3441A'}},
    {types: ['class-name', 'builtin', 'type', 'namespace', 'tag', 'constant', 'boolean'], style: {color: '#0F766E'}},
    {types: ['function', 'method'], style: {color: '#1D4ED8'}},
    {types: ['number', 'attr-name', 'property', 'symbol', 'variable'], style: {color: '#7C3AED'}},
    {types: ['deleted'], style: {color: '#B42318'}},
    {types: ['punctuation', 'operator'], style: {color: '#4A443B'}},
  ],
};

export const afterHoursDark: PrismTheme = {
  plain: {color: '#EFE9DE', backgroundColor: '#1C1A16'},
  styles: [
    {types: ['comment', 'prolog', 'doctype', 'cdata'], style: {color: '#8F887C', fontStyle: 'italic'}},
    {types: ['keyword', 'operator-keyword', 'atrule', 'important', 'selector'], style: {color: '#C6F24E'}},
    {types: ['string', 'char', 'attr-value', 'regex', 'inserted'], style: {color: '#FFB38A'}},
    {types: ['class-name', 'builtin', 'type', 'namespace', 'tag', 'constant', 'boolean'], style: {color: '#5EEAD4'}},
    {types: ['function', 'method'], style: {color: '#93C5FD'}},
    {types: ['number', 'attr-name', 'property', 'symbol', 'variable'], style: {color: '#C4A7FF'}},
    {types: ['deleted'], style: {color: '#FF8A80'}},
    {types: ['punctuation', 'operator'], style: {color: '#B8B0A3'}},
  ],
};
