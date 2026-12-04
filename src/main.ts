import { Store } from './core/store';
import { mountApp } from './ui/app';

const store = new Store();
store.restoreLocal();
mountApp(document.getElementById('app')!, store);
