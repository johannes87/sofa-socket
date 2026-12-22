ObjC.import('Cocoa');
ObjC.import('WebKit');

// Global references so nothing gets released from memory
var app, win, web, winDelegate, storeHandler, defaults;

var SUITE = 'io.github.johannes87.websocketremoteforkodi';

ObjC.registerSubclass({
  name: 'KFWindowDelegate',
  methods: {
    'windowWillClose:': {
      types: ['void', ['id']],
      implementation: function (n) { $.NSApplication.sharedApplication.terminate(null); }
    }
  }
});

ObjC.registerSubclass({
  name: 'KFStoreHandler',
  methods: {
    'userContentController:didReceiveScriptMessage:': {
      types: ['void', ['id', 'id']],
      implementation: function (ucc, msg) {
        try {
          var body = ObjC.deepUnwrap(msg.body);
          if (body && typeof body.key === 'string') {
            var all = ObjC.deepUnwrap(defaults.dictionaryForKey('store')) || {};
            all[body.key] = String(body.value);
            defaults.setObjectForKey($(all), 'store');
          }
        } catch (e) {}
      }
    }
  }
});

function menuItem(title, action, key) {
  return $.NSMenuItem.alloc.initWithTitleActionKeyEquivalent(title, action, key);
}

function buildMenu() {
  var main = $.NSMenu.alloc.init;

  var appItem = menuItem('', null, '');
  var appMenu = $.NSMenu.alloc.initWithTitle('WebSocket Remote for Kodi');
  appMenu.addItem(menuItem('Hide WebSocket Remote for Kodi', 'hide:', 'h'));
  appMenu.addItem($.NSMenuItem.separatorItem);
  appMenu.addItem(menuItem('Quit WebSocket Remote for Kodi', 'terminate:', 'q'));
  appItem.submenu = appMenu;
  main.addItem(appItem);

  var editItem = menuItem('', null, '');
  var edit = $.NSMenu.alloc.initWithTitle('Edit');
  edit.addItem(menuItem('Undo', 'undo:', 'z'));
  edit.addItem(menuItem('Cut', 'cut:', 'x'));
  edit.addItem(menuItem('Copy', 'copy:', 'c'));
  edit.addItem(menuItem('Paste', 'paste:', 'v'));
  edit.addItem(menuItem('Select All', 'selectAll:', 'a'));
  editItem.submenu = edit;
  main.addItem(editItem);

  var winItem = menuItem('', null, '');
  var wm = $.NSMenu.alloc.initWithTitle('Window');
  wm.addItem(menuItem('Minimize', 'performMiniaturize:', 'm'));
  wm.addItem(menuItem('Close', 'performClose:', 'w'));
  wm.addItem(menuItem('Reload', 'reload:', 'r'));
  winItem.submenu = wm;
  main.addItem(winItem);

  app.mainMenu = main;
}

function run(argv) {
  var resDir = argv[0];
  defaults = $.NSUserDefaults.alloc.initWithSuiteName(SUITE);

  // Show "WebSocket Remote for Kodi" instead of "osascript" in the menu bar: the running program is
  // osascript, so patch its in-memory bundle info before AppKit reads it.
  try {
    var bundle = $.NSBundle.mainBundle;
    [bundle.infoDictionary, bundle.localizedInfoDictionary].forEach(function (d) {
      if (d && !d.isNil() && d.isKindOfClass($.NSMutableDictionary)) {
        d.setObjectForKey($('WebSocket Remote for Kodi'), 'CFBundleName');
        d.setObjectForKey($('WebSocket Remote for Kodi'), 'CFBundleDisplayName');
      }
    });
  } catch (e) {}

  app = $.NSApplication.sharedApplication;
  app.setActivationPolicy(0); // NSApplicationActivationPolicyRegular
  try { $.NSProcessInfo.processInfo.processName = 'WebSocket Remote for Kodi'; } catch (e) {}
  try {
    var icon = $.NSImage.alloc.initWithContentsOfFile(resDir + '/AppIcon.icns');
    if (icon && !icon.isNil()) app.applicationIconImage = icon;
  } catch (e) {}
  buildMenu();

  // Inject saved values (IP, port) before the page loads
  var saved = ObjC.deepUnwrap(defaults.dictionaryForKey('store')) || {};
  var ucc = $.WKUserContentController.alloc.init;
  ucc.addUserScript($.WKUserScript.alloc.initWithSourceInjectionTimeForMainFrameOnly(
    'window.__kodiSaved = ' + JSON.stringify(saved) + ';', 0, true));
  storeHandler = $.KFStoreHandler.alloc.init;
  ucc.addScriptMessageHandlerName(storeHandler, 'kodiStore');

  var conf = $.WKWebViewConfiguration.alloc.init;
  conf.userContentController = ucc;

  var w = 460, h = 860;
  var screen = $.NSScreen.mainScreen;
  if (screen && !screen.isNil()) {
    var vis = screen.visibleFrame;
    if (vis.size.height - 40 < h) h = Math.max(500, vis.size.height - 40);
  }
  var rect = $.NSMakeRect(0, 0, w, h);

  web = $.WKWebView.alloc.initWithFrameConfiguration(rect, conf);
  try { web.setValueForKey($.NSNumber.numberWithBool(false), 'drawsBackground'); } catch (e) {}

  // Titled | Closable | Miniaturizable | Resizable
  win = $.NSWindow.alloc.initWithContentRectStyleMaskBackingDefer(rect, 1 | 2 | 4 | 8, 2, false);
  win.releasedWhenClosed = false;
  win.title = 'WebSocket Remote for Kodi';
  win.backgroundColor = $.NSColor.colorWithSRGBRedGreenBlueAlpha(0.071, 0.078, 0.094, 1);
  win.minSize = $.NSMakeSize(360, 420);
  win.contentView = web;
  win.setFrameAutosaveName('MainWindow');
  winDelegate = $.KFWindowDelegate.alloc.init;
  win.delegate = winDelegate;

  var fileUrl = $.NSURL.fileURLWithPath(resDir + '/remote.html');
  web.loadFileURLAllowingReadAccessToURL(fileUrl, $.NSURL.fileURLWithPath(resDir));

  if (!win.setFrameUsingName('MainWindow')) win.center;
  win.makeKeyAndOrderFront(null);
  app.activateIgnoringOtherApps(true);
  app.run;
}
