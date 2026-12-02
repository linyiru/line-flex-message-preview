// Side-effect entry: importing it registers <flex-message>.
import { defineFlexMessageElement } from './element.ts';

defineFlexMessageElement();

export * from './element.ts';
