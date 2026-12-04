import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:zaad_auth/zaad_auth.dart';
import 'constants/api_config.dart';
import 'restaurant_workspace.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  SystemChrome.setSystemUIOverlayStyle(
    const SystemUiOverlayStyle(statusBarColor: Colors.transparent),
  );
  runApp(const ZaadKitchenPartnerApp());
}

class ZaadKitchenPartnerApp extends StatelessWidget {
  const ZaadKitchenPartnerApp({this.authApi, super.key});

  final AuthApi? authApi;

  @override
  Widget build(BuildContext context) {
    final api = authApi ?? AuthApi(baseUrl: ApiConfig.baseUrl);
    return MaterialApp(
      title: 'تطبيق زاد للمطابخ (ZAAD Kitchen Partner)',
      debugShowCheckedModeBanner: false,
      theme: buildZaadAppTheme(),
      builder: (context, child) {
        return Directionality(
          textDirection: TextDirection.rtl,
          child: child!,
        );
      },
      home: AuthGate(
        api: api,
        role: 'restaurant',
        title: 'زاد - شريك المطبخ',
        childBuilder: (context, user, onLogout) => RestaurantWorkspace(
          api: api,
          onLogout: onLogout,
        ),
      ),
    );
  }
}
