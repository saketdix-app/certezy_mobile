// iOS 27 stops apps at launch unless they use the scene life cycle.
// Expo ships ExpoAppSceneDelegate for this, but the iOS template still starts
// React Native from the app delegate. This plugin switches the app over:
//   • Info.plist: one window scene, delegate EXExpoAppSceneDelegate (from expo);
//   • AppDelegate: conforms to ExpoReactNativeFactoryProvider and no longer
//     makes its own window (the scene delegate creates it and starts React Native).
const { withInfoPlist, withAppDelegate } = require("expo/config-plugins");

const withSceneManifest = (config) =>
  withInfoPlist(config, (c) => {
    c.modResults.UIApplicationSceneManifest = {
      UIApplicationSupportsMultipleScenes: false,
      UISceneConfigurations: {
        UIWindowSceneSessionRoleApplication: [
          {
            UISceneConfigurationName: "Default Configuration",
            UISceneDelegateClassName: "EXExpoAppSceneDelegate",
          },
        ],
      },
    };
    return c;
  });

const withSceneAppDelegate = (config) =>
  withAppDelegate(config, (c) => {
    if (c.modResults.language !== "swift") throw new Error("withSceneLifecycle: expected a Swift AppDelegate");
    let src = c.modResults.contents;
    if (!src.includes("ExpoReactNativeFactoryProvider")) {
      const decl = /class AppDelegate: ExpoAppDelegate\s*\{/;
      if (!decl.test(src)) throw new Error("withSceneLifecycle: AppDelegate class declaration not found");
      src = src.replace(decl, "class AppDelegate: ExpoAppDelegate, ExpoReactNativeFactoryProvider {");
    }
    // The scene delegate makes the window and starts React Native into it
    const start = /\n#if os\(iOS\) \|\| os\(tvOS\)\n\s*window = UIWindow\(frame: UIScreen\.main\.bounds\)\n\s*factory\.startReactNative\([\s\S]*?\)\n#endif\n/;
    if (start.test(src)) src = src.replace(start, "\n    // Window and React Native start in ExpoAppSceneDelegate (scene life cycle, iOS 27)\n");
    else if (!src.includes("ExpoAppSceneDelegate (scene life cycle")) throw new Error("withSceneLifecycle: React Native start block not found in AppDelegate");
    c.modResults.contents = src;
    return c;
  });

module.exports = (config) => withSceneAppDelegate(withSceneManifest(config));
