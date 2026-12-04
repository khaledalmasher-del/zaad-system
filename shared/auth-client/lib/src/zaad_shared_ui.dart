import 'dart:math' as math;
import 'dart:ui';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

class ZaadApiConfig {
  static const String _definedUrl = String.fromEnvironment('ZAAD_API_URL');

  static String get baseUrl {
    if (_definedUrl.isNotEmpty) return _definedUrl;
    if (!kIsWeb && defaultTargetPlatform == TargetPlatform.android) {
      return 'http://10.0.2.2:3000/api/v1';
    }
    return 'http://127.0.0.1:3000/api/v1';
  }
}

String? resolveZaadMediaUrl(dynamic raw, {String? apiBaseUrl}) {
  final trimmed = raw?.toString().trim() ?? '';
  if (trimmed.isEmpty) return null;
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed;
  }
  if (trimmed.startsWith('/')) {
    final base = Uri.tryParse(apiBaseUrl ?? ZaadApiConfig.baseUrl);
    if (base != null && base.hasScheme && base.host.isNotEmpty) {
      return base
          .replace(path: trimmed, query: null, fragment: null)
          .toString();
    }
  }
  return trimmed;
}

/// إحداثيات أحياء عمّان الشائعة مخزنة محلياً لتسريع الحسابات وتقليل استهلاك الخرائط
const Map<String, ({double lat, double lng})> zaadAmmanAreaCoordinates = {
  'خلدا': (lat: 31.9963, lng: 35.8458),
  'عبدون': (lat: 31.9462, lng: 35.8879),
  'الجبيهة': (lat: 32.0285, lng: 35.8691),
  'دابوق': (lat: 31.9896, lng: 35.8189),
  'تلاع العلي': (lat: 31.9935, lng: 35.8624),
  'الشميساني': (lat: 31.9665, lng: 35.9012),
  'الصويفية': (lat: 31.9547, lng: 35.8594),
  'الرابية': (lat: 31.9776, lng: 35.8758),
  'مرج الحمام': (lat: 31.9022, lng: 35.8511),
  'جبل عمّان': (lat: 31.9518, lng: 35.9228),
  'جبل عمان': (lat: 31.9518, lng: 35.9228),
  'الدوار السابع': (lat: 31.9539, lng: 35.8531),
};

({double lat, double lng}) zaadLookupAmmanCoords(String addressText) {
  for (final entry in zaadAmmanAreaCoordinates.entries) {
    if (addressText.contains(entry.key)) return entry.value;
  }
  return (lat: 31.963158, lng: 35.930359);
}

double zaadHaversineMeters(
  double lat1,
  double lng1,
  double lat2,
  double lng2,
) {
  const double r = 6371000.0;
  final dLat = (lat2 - lat1) * math.pi / 180.0;
  final dLng = (lng2 - lng1) * math.pi / 180.0;
  final a =
      math.sin(dLat / 2) * math.sin(dLat / 2) +
      math.cos(lat1 * math.pi / 180.0) *
          math.cos(lat2 * math.pi / 180.0) *
          math.sin(dLng / 2) *
          math.sin(dLng / 2);
  return 2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a));
}

double zaadEstimateAmmanDistanceKm(String fromArea, String toArea) {
  final a = zaadLookupAmmanCoords(fromArea);
  final b = zaadLookupAmmanCoords(toArea);
  final km = zaadHaversineMeters(a.lat, a.lng, b.lat, b.lng) / 1000.0;
  return km < 0.8 ? 1.8 : km;
}

class ZaadColors {
  static const Color white = Color(0xFFFFFFFF);
  static const Color brown = Color(0xFF8B5A2B);
  static const Color brownDark = Color(0xFF6B421D);
  static const Color brownSoft = Color(0xFFA67B5B);
  static const Color espresso = Color(0xFF3A2C21);
  static const Color espressoDeep = Color(0xFF2B2017);
  static const Color textDark = Color(0xFF3E2716);
  static const Color gold = Color(0xFFD49A42);
  static const Color goldLight = Color(0xFFF3DFC1);
  static const Color cream = Color(0xFFFAF6F0);
  static const Color sand = Color(0xFFEFE6D8);
  static const Color shellBg = Color(0xFFF6F2EC);
  static const Color bambooBase = Color(0xFFD7AD63);
  static const Color olive = Color(0xFF4D7C0F);
}

bool isValidJordanPhone(String value) {
  final normalized = value.replaceAll(RegExp(r'[\s\-\(\)]'), '');
  return RegExp(r'^(\+9627[789]\d{7}|07[789]\d{7})$').hasMatch(normalized);
}

String normalizeJordanPhone(String value) {
  final cleaned = value.replaceAll(RegExp(r'[\s\-\(\)]'), '');
  if (RegExp(r'^07[789]\d{7}$').hasMatch(cleaned)) {
    return '+962${cleaned.substring(1)}';
  }
  return value.trim();
}

String formatJOD(num amount, {bool withUnit = true}) {
  final formatted = amount.toDouble().toStringAsFixed(3);
  return withUnit ? '$formatted د.أ' : formatted;
}

ThemeData buildZaadAppTheme() {
  return ThemeData(
    useMaterial3: true,
    colorScheme: ColorScheme.fromSeed(
      seedColor: ZaadColors.brown,
      primary: ZaadColors.brown,
      secondary: ZaadColors.gold,
      surface: ZaadColors.cream,
    ),
    scaffoldBackgroundColor: ZaadColors.shellBg,
    textTheme: ThemeData.light().textTheme.apply(
      bodyColor: ZaadColors.textDark,
      displayColor: ZaadColors.textDark,
    ),
    fontFamily: 'Roboto',
  );
}

void showZaadSnack(BuildContext context, String msg) {
  ScaffoldMessenger.of(context).clearSnackBars();
  ScaffoldMessenger.of(context).showSnackBar(
    SnackBar(
      content: Text(
        msg,
        textAlign: TextAlign.center,
        style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 12),
      ),
      backgroundColor: const Color(0xEB2D1E12),
      behavior: SnackBarBehavior.floating,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
    ),
  );
}

/// نسيج الحصيرة المنسوجة الدقيق المطابق تماماً لنموذج زاد 2027 (مُسرّع بـ GPU Shader Tile)
class WovenMatPainter extends CustomPainter {
  final double opacity;
  final bool subtleOverlay;

  const WovenMatPainter({this.opacity = 1.0, this.subtleOverlay = false});

  static final Map<String, ImageShader> _tileShaderCache = {};
  static final Float64List _halfScaleMatrix = Float64List.fromList([
    0.5, 0, 0, 0,
    0, 0.5, 0, 0,
    0, 0, 1, 0,
    0, 0, 0, 1,
  ]);

  ImageShader _getOrBuildTileShader() {
    final key = '${subtleOverlay ? 1 : 0}_${(opacity * 100).round()}';
    final cached = _tileShaderCache[key];
    if (cached != null) return cached;

    if (_tileShaderCache.length > 16) {
      _tileShaderCache.clear();
    }

    const int tilePx = 36; // 18 logical px at 2x resolution
    const double tile = 36.0;
    const double unit = tile / 24.0;
    final recorder = PictureRecorder();
    final tileCanvas = Canvas(
      recorder,
      const Rect.fromLTWH(0, 0, tile, tile),
    );

    final basePaint = Paint()
      ..color = subtleOverlay
          ? const Color(0xFFD6AC60).withValues(alpha: 0.28 * opacity)
          : const Color(0xFFD6AC60).withValues(alpha: opacity);
    tileCanvas.drawRect(const Rect.fromLTWH(0, 0, tile, tile), basePaint);

    final alphaScale = subtleOverlay ? 0.36 * opacity : opacity;
    final pLight1 = Paint()
      ..color = const Color(0xFFE5C27D).withValues(alpha: alphaScale);
    final pLight2 = Paint()
      ..color = const Color(0xFFDFB870).withValues(alpha: alphaScale);
    final pMid = Paint()
      ..color = const Color(0xFFC79446).withValues(alpha: alphaScale);
    final pDark = Paint()
      ..color = const Color(0xFFB98438).withValues(alpha: alphaScale);

    final strokeBrown = Paint()
      ..color = const Color(
        0xFF8B5A2B,
      ).withValues(alpha: (subtleOverlay ? 0.24 : 0.42) * opacity)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.3;
    final strokeDark = Paint()
      ..color = const Color(
        0xFF73471E,
      ).withValues(alpha: (subtleOverlay ? 0.26 : 0.45) * opacity)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.3;

    void drawCell(double lx, double ly, double lw, double lh, Paint fill, Paint stroke) {
      final r = Rect.fromLTWH(lx * unit, ly * unit, lw * unit, lh * unit);
      tileCanvas.drawRect(r, fill);
      tileCanvas.drawRect(r, stroke);
    }

    drawCell(0, 0, 12, 4, pLight1, strokeBrown);
    drawCell(12, 0, 4, 12, pMid, strokeDark);
    drawCell(16, 0, 8, 4, pLight2, strokeBrown);
    drawCell(0, 4, 4, 12, pMid, strokeDark);
    drawCell(4, 4, 8, 4, pLight2, strokeBrown);
    drawCell(16, 4, 4, 12, pLight1, strokeDark);
    drawCell(20, 4, 4, 12, pDark, strokeDark);
    drawCell(4, 8, 8, 4, pLight1, strokeBrown);
    drawCell(12, 12, 12, 4, pLight2, strokeBrown);
    drawCell(0, 16, 12, 4, pMid, strokeDark);
    drawCell(12, 16, 4, 8, pLight2, strokeDark);
    drawCell(16, 16, 8, 4, pMid, strokeBrown);
    drawCell(0, 20, 12, 4, pLight1, strokeBrown);
    drawCell(16, 20, 8, 4, pDark, strokeDark);

    final picture = recorder.endRecording();
    final image = picture.toImageSync(tilePx, tilePx);
    picture.dispose();
    final shader = ImageShader(
      image,
      TileMode.repeated,
      TileMode.repeated,
      _halfScaleMatrix,
    );
    _tileShaderCache[key] = shader;
    return shader;
  }

  @override
  void paint(Canvas canvas, Size size) {
    final shader = _getOrBuildTileShader();
    canvas.drawRect(Offset.zero & size, Paint()..shader = shader);

    if (!subtleOverlay) {
      final vignette = Paint()
        ..shader = RadialGradient(
          center: const Alignment(0, -0.45),
          radius: 1.05,
          colors: [
            const Color(0xFFFFF8E1).withValues(alpha: 0.24 * opacity),
            const Color(0xFF784A1C).withValues(alpha: 0.22 * opacity),
          ],
        ).createShader(Offset.zero & size);
      canvas.drawRect(Offset.zero & size, vignette);
    }
  }

  @override
  bool shouldRepaint(covariant WovenMatPainter oldDelegate) =>
      oldDelegate.opacity != opacity ||
      oldDelegate.subtleOverlay != subtleOverlay;
}

class AmmanRouteMapPainter extends CustomPainter {
  final bool showRoute;
  const AmmanRouteMapPainter({required this.showRoute});

  @override
  void paint(Canvas canvas, Size size) {
    final bgPaint = Paint()..color = ZaadColors.sand;
    canvas.drawRect(Offset.zero & size, bgPaint);

    final gridPaint = Paint()
      ..color = ZaadColors.brown.withValues(alpha: 0.12)
      ..strokeWidth = 1;
    const double gridStep = 28.0;
    for (double x = 0; x < size.width; x += gridStep) {
      canvas.drawLine(Offset(x, 0), Offset(x, size.height), gridPaint);
    }
    for (double y = 0; y < size.height; y += gridStep) {
      canvas.drawLine(Offset(0, y), Offset(size.width, y), gridPaint);
    }

    final roadPaint = Paint()
      ..color = Colors.white.withValues(alpha: 0.85)
      ..strokeWidth = 9;
    canvas.drawLine(
      Offset(0, size.height * 0.50),
      Offset(size.width, size.height * 0.50),
      roadPaint,
    );
    canvas.drawLine(
      Offset(size.width * 0.42, 0),
      Offset(size.width * 0.42, size.height),
      roadPaint,
    );

    if (showRoute) {
      final path = Path()
        ..moveTo(size.width * 0.24, size.height * 0.28)
        ..quadraticBezierTo(
          size.width * 0.52,
          size.height * 0.34,
          size.width * 0.76,
          size.height * 0.68,
        );
      final routePaint = Paint()
        ..color = ZaadColors.brown
        ..style = PaintingStyle.stroke
        ..strokeWidth = 4;
      canvas.drawPath(path, routePaint);
    }
  }

  @override
  bool shouldRepaint(covariant AmmanRouteMapPainter oldDelegate) =>
      oldDelegate.showRoute != showRoute;
}

/// glass-2027 from HTML spec
double zaadHorizontalPadding(double width) {
  if (width >= 1360) return 36;
  if (width >= 900) return 28;
  if (width >= 600) return 20;
  return 16;
}

class ZaadResponsiveGrid extends StatelessWidget {
  const ZaadResponsiveGrid({
    super.key,
    required this.children,
    this.mobileCols = 1,
    this.tabletCols = 2,
    this.desktopCols = 3,
    this.smallPhoneCols,
    this.spacing = 12,
    this.runSpacing = 12,
    this.fillSingleRowWhenFewer = true,
  });

  final List<Widget> children;
  final int mobileCols;
  final int tabletCols;
  final int desktopCols;
  final int? smallPhoneCols;
  final double spacing;
  final double runSpacing;
  final bool fillSingleRowWhenFewer;

  @override
  Widget build(BuildContext context) {
    if (children.isEmpty) return const SizedBox.shrink();
    return LayoutBuilder(
      builder: (context, constraints) {
        final w = constraints.maxWidth.isFinite
            ? constraints.maxWidth
            : MediaQuery.sizeOf(context).width;
        final maxCols = w >= 1120
            ? desktopCols
            : w >= 680
            ? tabletCols
            : w < 340
            ? (smallPhoneCols ?? mobileCols)
            : mobileCols;
        final cols = fillSingleRowWhenFewer && children.length < maxCols
            ? children.length
            : maxCols;
        if (cols <= 1) {
          return Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              for (var i = 0; i < children.length; i++) ...[
                children[i],
                if (i < children.length - 1) SizedBox(height: runSpacing),
              ],
            ],
          );
        }
        final rows = <Widget>[];
        for (var i = 0; i < children.length; i += cols) {
          final slice = children.sublist(
            i,
            (i + cols) > children.length ? children.length : (i + cols),
          );
          rows.add(
            IntrinsicHeight(
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  for (var colIdx = 0; colIdx < cols; colIdx++) ...[
                    Expanded(
                      child: colIdx < slice.length
                          ? SizedBox(
                              width: double.infinity,
                              child: slice[colIdx],
                            )
                          : const SizedBox.shrink(),
                    ),
                    if (colIdx < cols - 1) SizedBox(width: spacing),
                  ],
                ],
              ),
            ),
          );
          if (i + cols < children.length) {
            rows.add(SizedBox(height: runSpacing));
          }
        }
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: rows,
        );
      },
    );
  }
}

class GlassContainer extends StatelessWidget {
  final Widget child;
  final EdgeInsetsGeometry? padding;
  final EdgeInsetsGeometry? margin;
  final double borderRadius;
  final Color? tintColor;
  final Border? border;
  final bool blur;

  const GlassContainer({
    super.key,
    required this.child,
    this.padding,
    this.margin,
    this.borderRadius = 24,
    this.tintColor,
    this.border,
    this.blur = false,
  });

  @override
  Widget build(BuildContext context) {
    final surface = Container(
      padding: padding,
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(borderRadius),
        gradient: LinearGradient(
          begin: Alignment.topRight,
          end: Alignment.bottomLeft,
          colors: [
            (tintColor ?? ZaadColors.white).withValues(alpha: blur ? 0.80 : 0.90),
            (tintColor ?? const Color(0xFFFAF5ED)).withValues(
              alpha: blur ? 0.58 : 0.78,
            ),
          ],
        ),
        border: border ??
            Border.all(
              color: Colors.white.withValues(alpha: 0.94),
              width: 1.2,
            ),
      ),
      child: child,
    );

    return Container(
      margin: margin,
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(borderRadius),
        boxShadow: [
          BoxShadow(
            color: const Color(0xFF5C3A1C).withValues(alpha: 0.11),
            blurRadius: 18,
            offset: const Offset(0, 8),
          ),
        ],
      ),
      child: blur
          ? ClipRRect(
              borderRadius: BorderRadius.circular(borderRadius),
              child: BackdropFilter(
                filter: ImageFilter.blur(sigmaX: 16, sigmaY: 16),
                child: surface,
              ),
            )
          : surface,
    );
  }
}

/// woven-glass-tile from HTML spec
class WovenGlassTile extends StatelessWidget {
  final Widget child;
  final EdgeInsetsGeometry? padding;
  final EdgeInsetsGeometry? margin;
  final double borderRadius;
  final VoidCallback? onTap;

  const WovenGlassTile({
    super.key,
    required this.child,
    this.padding,
    this.margin,
    this.borderRadius = 28,
    this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final card = RepaintBoundary(
      child: Container(
        margin: margin,
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(borderRadius),
          boxShadow: [
            BoxShadow(
              color: const Color(0xFF5F3E20).withValues(alpha: 0.12),
              blurRadius: 16,
              offset: const Offset(0, 7),
            ),
          ],
        ),
        child: ClipRRect(
          borderRadius: BorderRadius.circular(borderRadius),
          child: Stack(
            children: [
              Positioned.fill(
                child: DecoratedBox(
                  decoration: BoxDecoration(
                    color: const Color(0xFFEBDFCB).withValues(alpha: 0.72),
                  ),
                ),
              ),
              Positioned.fill(
                child: CustomPaint(
                  painter: const WovenMatPainter(
                    opacity: 0.85,
                    subtleOverlay: true,
                  ),
                ),
              ),
              Positioned.fill(
                child: DecoratedBox(
                  decoration: BoxDecoration(
                    gradient: LinearGradient(
                      begin: Alignment.topRight,
                      end: Alignment.bottomLeft,
                      colors: [
                        Colors.white.withValues(alpha: 0.80),
                        const Color(0xFFF4ECDF).withValues(alpha: 0.62),
                        Colors.white.withValues(alpha: 0.76),
                      ],
                    ),
                    borderRadius: BorderRadius.circular(borderRadius),
                    border: Border.all(
                      color: Colors.white.withValues(alpha: 0.94),
                      width: 1.5,
                    ),
                  ),
                ),
              ),
              Container(width: double.infinity, padding: padding, child: child),
            ],
          ),
        ),
      ),
    );
    if (onTap == null) return card;
    return Material(
      color: Colors.transparent,
      child: InkWell(
        borderRadius: BorderRadius.circular(borderRadius),
        onTap: onTap,
        child: card,
      ),
    );
  }
}

/// Embossed ZAAD Crest matching Screen 0 SVG Artwork
class ZaadEmbossedLogo extends StatelessWidget {
  final String subtitle;

  const ZaadEmbossedLogo({
    super.key,
    this.subtitle = 'HOMEMADE DELIVERY',
  });

  @override
  Widget build(BuildContext context) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        CustomPaint(
          size: const Size(120, 44),
          painter: _ChefHatCrestPainter(),
        ),
        ShaderMask(
          shaderCallback: (bounds) => const LinearGradient(
            begin: Alignment.topCenter,
            end: Alignment.bottomCenter,
            colors: [Color(0xFFA66E3E), Color(0xFF855227), Color(0xFF613917)],
          ).createShader(bounds),
          child: const Text(
            'ZAAD',
            textAlign: TextAlign.center,
            style: TextStyle(
              fontSize: 54,
              height: 0.95,
              fontWeight: FontWeight.w900,
              letterSpacing: 6,
              color: Colors.white,
              shadows: [
                Shadow(
                  color: Color(0x783A1F0A),
                  offset: Offset(0, 4),
                  blurRadius: 6,
                ),
                Shadow(
                  color: Color(0x8CF6D5AE),
                  offset: Offset(0, -1),
                  blurRadius: 2,
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 2),
        CustomPaint(
          size: const Size(220, 28),
          painter: _ScooterSwooshPainter(),
        ),
        const SizedBox(height: 2),
        Text(
          subtitle,
          textAlign: TextAlign.center,
          style: const TextStyle(
            fontSize: 12.5,
            fontWeight: FontWeight.w900,
            letterSpacing: 3.2,
            color: Color(0xFF6B3E17),
            shadows: [
              Shadow(
                color: Color(0x8CF6D5AE),
                offset: Offset(0, -1),
                blurRadius: 1,
              ),
            ],
          ),
        ),
      ],
    );
  }
}

class _ChefHatCrestPainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final cx = size.width / 2;
    final steamPaint = Paint()
      ..color = const Color(0xFF7A4920)
      ..strokeWidth = 2.6
      ..strokeCap = StrokeCap.round
      ..style = PaintingStyle.stroke;

    final s1 = Path()
      ..moveTo(cx - 8, 12)
      ..cubicTo(cx - 12, 7, cx - 5, 4, cx - 8, 0);
    final s2 = Path()
      ..moveTo(cx + 6, 11)
      ..cubicTo(cx + 2, 6, cx + 9, 3, cx + 6, 0);
    canvas.drawPath(s1, steamPaint);
    canvas.drawPath(s2, steamPaint);

    final hatPaint = Paint()
      ..shader = const LinearGradient(
        begin: Alignment.topCenter,
        end: Alignment.bottomCenter,
        colors: [Color(0xFFA66E3E), Color(0xFF613917)],
      ).createShader(Rect.fromLTWH(cx - 32, 12, 64, 30));

    final hat = Path()
      ..moveTo(cx - 22, 34)
      ..cubicTo(cx - 31, 34, cx - 34, 24, cx - 26, 19)
      ..cubicTo(cx - 24, 12, cx - 12, 10, cx - 6, 16)
      ..cubicTo(cx, 9, cx + 14, 10, cx + 18, 17)
      ..cubicTo(cx + 26, 14, cx + 34, 22, cx + 28, 30)
      ..cubicTo(cx + 32, 34, cx + 26, 37, cx + 19, 37)
      ..lineTo(cx - 19, 37)
      ..close();
    canvas.drawShadow(hat, const Color(0xFF3A1F0A), 3, false);
    canvas.drawPath(hat, hatPaint);
    canvas.drawRRect(
      RRect.fromRectAndRadius(
        Rect.fromLTWH(cx - 19, 39, 38, 4),
        const Radius.circular(2),
      ),
      hatPaint,
    );
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}

class _ScooterSwooshPainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final fill = Paint()
      ..shader = const LinearGradient(
        colors: [Color(0xFF855227), Color(0xFF613917)],
      ).createShader(Offset.zero & size);

    final swoosh = Path()
      ..moveTo(8, 18)
      ..quadraticBezierTo(68, 7, 130, 16)
      ..quadraticBezierTo(154, 19, 176, 15)
      ..quadraticBezierTo(128, 24, 70, 17)
      ..close();
    canvas.drawPath(swoosh, fill);

    canvas.drawRRect(
      RRect.fromRectAndRadius(
        const Rect.fromLTWH(142, 8, 18, 2.5),
        const Radius.circular(1.2),
      ),
      fill,
    );
    canvas.drawRRect(
      RRect.fromRectAndRadius(
        const Rect.fromLTWH(136, 13, 22, 2.5),
        const Radius.circular(1.2),
      ),
      fill,
    );

    // Scooter silhouette
    canvas.drawRRect(
      RRect.fromRectAndRadius(
        const Rect.fromLTWH(168, 5, 13, 10),
        const Radius.circular(2),
      ),
      fill,
    );
    final body = Path()
      ..moveTo(182, 14)
      ..lineTo(192, 14)
      ..lineTo(196, 6)
      ..lineTo(190, 6)
      ..lineTo(190, 3)
      ..lineTo(198, 3)
      ..lineTo(201, 15)
      ..cubicTo(204, 15, 206, 18, 206, 21)
      ..lineTo(177, 21)
      ..close();
    canvas.drawPath(body, fill);
    canvas.drawCircle(const Offset(177, 23), 4.5, fill);
    canvas.drawCircle(const Offset(199, 23), 4.5, fill);
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}
