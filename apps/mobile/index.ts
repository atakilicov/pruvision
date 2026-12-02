// The headless attendance task must be registered before the app renders,
// also when Android starts the process for it without any screen.
import './src/background/register';
import 'expo-router/entry';
