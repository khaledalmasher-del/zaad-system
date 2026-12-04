import 'package:flutter/material.dart';

import '../zaad_auth.dart';

typedef AuthenticatedWidgetBuilder =
    Widget Function(
      BuildContext context,
      Map<String, dynamic> user,
      Future<void> Function() onLogout,
    );

class AuthGate extends StatefulWidget {
  const AuthGate({
    required this.api,
    required this.role,
    required this.title,
    required this.childBuilder,
    super.key,
  });

  final AuthApi api;
  final String role;
  final String title;
  final AuthenticatedWidgetBuilder childBuilder;

  @override
  State<AuthGate> createState() => _AuthGateState();
}

class _AuthGateState extends State<AuthGate> {
  Map<String, dynamic>? _user;
  bool _isLoading = true;
  String? _restoreError;
  bool _skipPhoneVerification = false;

  @override
  void initState() {
    super.initState();
    _restore();
  }

  Future<void> _restore() async {
    try {
      final user = await widget.api.restoreSession();
      if (!mounted) return;
      setState(() {
        _user = user;
        _isLoading = false;
        _restoreError = null;
      });
    } on AuthException catch (error) {
      if (!mounted) return;
      setState(() {
        _isLoading = false;
        _restoreError = error.message;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _isLoading = false;
        _restoreError =
            'تعذر الاتصال بالخادم. تحقق من اتصال الإنترنت وحاول مجددًا.';
      });
    }
  }

  void _onAuthenticated(Map<String, dynamic> user) {
    final roles = user['roles'];
    if (roles is! List || !roles.contains(widget.role)) {
      throw AuthException(
        'هذا الحساب لا يملك صلاحية الدخول إلى ${widget.title}',
      );
    }
    setState(() {
      _user = user;
      _skipPhoneVerification = false;
    });
  }

  Future<void> _logout() async {
    try {
      await widget.api.logout();
    } finally {
      if (mounted) {
        setState(() {
          _user = null;
          _skipPhoneVerification = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_isLoading) {
      return const Scaffold(body: Center(child: CircularProgressIndicator()));
    }
    if (_restoreError != null) {
      return _RestoreError(message: _restoreError!, onRetry: _restore);
    }
    final user = _user;
    if (user == null) {
      return AuthEntryPage(
        api: widget.api,
        role: widget.role,
        title: widget.title,
        onAuthenticated: _onAuthenticated,
      );
    }
    final needsPhoneVerification = user['phoneVerifiedAt'] == null;
    final needsEmailVerification =
        user['email'] is String && user['emailVerifiedAt'] == null;
    if ((needsPhoneVerification || needsEmailVerification) &&
        !_skipPhoneVerification) {
      return PhoneVerificationPage(
        api: widget.api,
        user: user,
        onVerified: (updatedUser) => setState(() => _user = updatedUser),
        onContinue: () => setState(() => _skipPhoneVerification = true),
        onLogout: _logout,
      );
    }
    return widget.childBuilder(context, user, _logout);
  }
}

class AuthEntryPage extends StatefulWidget {
  const AuthEntryPage({
    required this.api,
    required this.role,
    required this.title,
    required this.onAuthenticated,
    super.key,
  });

  final AuthApi api;
  final String role;
  final String title;
  final ValueChanged<Map<String, dynamic>> onAuthenticated;

  @override
  State<AuthEntryPage> createState() => _AuthEntryPageState();
}

class _AuthEntryPageState extends State<AuthEntryPage> {
  final _formKey = GlobalKey<FormState>();
  final _name = TextEditingController();
  final _phone = TextEditingController();
  final _email = TextEditingController();
  final _password = TextEditingController();
  bool _register = false;
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _name.dispose();
    _phone.dispose();
    _email.dispose();
    _password.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final normalizedPhone = _phone.text.contains('@')
          ? _phone.text.trim()
          : normalizeJordanPhone(_phone.text);
      final user = _register
          ? await widget.api.registerCustomer(
              fullName: _name.text.trim(),
              phone: normalizedPhone,
              email: _email.text.trim(),
              password: _password.text,
            )
          : await widget.api.login(
              login: normalizedPhone,
              password: _password.text,
            );
      final roles = user['roles'];
      if (roles is! List || !roles.contains(widget.role)) {
        await widget.api.logout();
        throw AuthException(
          'هذا الحساب لا يملك صلاحية الدخول إلى ${widget.title}',
        );
      }
      if (!mounted) return;
      widget.onAuthenticated(user);
    } on AuthException catch (error) {
      if (mounted) setState(() => _error = error.message);
    } catch (_) {
      if (mounted)
        setState(() => _error = 'تعذر الاتصال بالخادم. حاول مجددًا.');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _openPasswordReset() async {
    await showDialog<void>(
      context: context,
      builder: (context) => _PasswordResetDialog(api: widget.api),
    );
  }

  @override
  Widget build(BuildContext context) {
    final canRegister = widget.role == 'customer';
    final crestSubtitle = switch (widget.role) {
      'captain' => 'CAPTAIN DELIVERY',
      'merchant' || 'restaurant' => 'KITCHEN PARTNER',
      _ => 'HOMEMADE DELIVERY',
    };
    final roleBadgeIcon = switch (widget.role) {
      'captain' => Icons.delivery_dining_rounded,
      'merchant' || 'restaurant' => Icons.storefront_rounded,
      _ => Icons.how_to_reg_rounded,
    };
    final heroTagline = switch (widget.role) {
      'captain' => 'بوابة كباتن التوصيل الساخن في عمّان',
      'merchant' || 'restaurant' => 'بوابة إدارة المطابخ البيتية والولائم',
      _ => 'أشهى الطبخات البيتية الأردنية لباب بيتك',
    };
    final loginSubtitle = switch (widget.role) {
      'captain' => 'استلام طلبات التوصيل، المسار الميداني، والأرباح',
      'merchant' || 'restaurant' => 'إدارة الطلبات الواردة، المنيو، والأرباح',
      _ => 'سجّل دخولك للبدء بتصفح المطابخ البيتية',
    };

    InputDecoration glassInputDecoration({
      required String label,
      required IconData icon,
      Widget? suffixIcon,
    }) {
      return InputDecoration(
        labelText: label,
        prefixIcon: Icon(icon, color: ZaadColors.brown, size: 19),
        suffixIcon: suffixIcon,
        filled: true,
        fillColor: Colors.white.withValues(alpha: 0.88),
        contentPadding: const EdgeInsets.symmetric(
          horizontal: 14,
          vertical: 13,
        ),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(18),
          borderSide: BorderSide(color: Colors.white.withValues(alpha: 0.95)),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(18),
          borderSide: BorderSide(color: Colors.white.withValues(alpha: 0.95)),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(18),
          borderSide: const BorderSide(color: ZaadColors.brown, width: 1.4),
        ),
      );
    }

    return Scaffold(
      backgroundColor: ZaadColors.bambooBase,
      body: Stack(
        children: [
          const Positioned.fill(
            child: CustomPaint(painter: WovenMatPainter(opacity: 1.0)),
          ),
          SafeArea(
            child: LayoutBuilder(
              builder: (context, constraints) {
                final w = constraints.maxWidth;
                final hPad = zaadHorizontalPadding(w);
                final isWide = w >= 840;
                final heroHeader = Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Center(
                      child: ZaadEmbossedLogo(subtitle: crestSubtitle),
                    ),
                    const SizedBox(height: 12),
                    Center(
                      child: Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 14,
                          vertical: 6,
                        ),
                        decoration: BoxDecoration(
                          color: Colors.white.withValues(alpha: 0.14),
                          borderRadius: BorderRadius.circular(999),
                          border: Border.all(
                            color: Colors.white.withValues(alpha: 0.28),
                          ),
                        ),
                        child: Text(
                          heroTagline,
                          textAlign: TextAlign.center,
                          style: const TextStyle(
                            fontSize: 11.5,
                            fontWeight: FontWeight.w700,
                            color: Colors.white,
                          ),
                        ),
                      ),
                    ),
                    if (isWide) ...[
                      const SizedBox(height: 16),
                      GlassContainer(
                        borderRadius: 24,
                        padding: const EdgeInsets.all(18),
                        tintColor: Colors.white.withValues(alpha: 0.72),
                        child: const Column(
                          children: [
                            Text(
                              'منصة زاد للأكلات البيتية في عمّان',
                              textAlign: TextAlign.center,
                              style: TextStyle(
                                fontSize: 14,
                                fontWeight: FontWeight.w900,
                                color: ZaadColors.brownDark,
                              ),
                            ),
                            SizedBox(height: 6),
                            Text(
                              'مطابخ منزلية مرخصة • دفع بالفيزا أو عند الاستلام • تتبع لحظي بالكابتن',
                              textAlign: TextAlign.center,
                              style: TextStyle(
                                fontSize: 11.5,
                                fontWeight: FontWeight.w600,
                                color: ZaadColors.brown,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ],
                );
                final formCard = GlassContainer(
                  borderRadius: 32,
                  padding: EdgeInsets.all(isWide ? 26 : 20),
                  child: Form(
                          key: _formKey,
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              Row(
                                children: [
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.start,
                                      children: [
                                        Text(
                                          _register
                                              ? 'إنشاء حساب عميل'
                                              : 'تسجيل الدخول',
                                          style: const TextStyle(
                                            fontSize: 17,
                                            fontWeight: FontWeight.w800,
                                            color: ZaadColors.brown,
                                          ),
                                        ),
                                        const SizedBox(height: 2),
                                        Text(
                                          _register
                                              ? 'أدخل بياناتك بالصيغة الأردنية للمتابعة'
                                              : loginSubtitle,
                                          style: const TextStyle(
                                            fontSize: 11,
                                            color: ZaadColors.brownSoft,
                                            fontWeight: FontWeight.w600,
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                  Container(
                                    width: 42,
                                    height: 42,
                                    decoration: BoxDecoration(
                                      color: ZaadColors.brown.withValues(
                                        alpha: 0.10,
                                      ),
                                      borderRadius: BorderRadius.circular(14),
                                    ),
                                    child: Icon(
                                      roleBadgeIcon,
                                      color: ZaadColors.brown,
                                      size: 21,
                                    ),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 16),
                              if (_register) ...[
                                TextFormField(
                                  controller: _name,
                                  decoration: glassInputDecoration(
                                    label: 'الاسم الكريم',
                                    icon: Icons.person_outline_rounded,
                                  ),
                                  validator: (value) =>
                                      value == null || value.trim().length < 2
                                      ? 'أدخل الاسم الكامل'
                                      : null,
                                ),
                                const SizedBox(height: 12),
                              ],
                              TextFormField(
                                controller: _phone,
                                keyboardType: _register
                                    ? TextInputType.phone
                                    : TextInputType.emailAddress,
                                decoration: glassInputDecoration(
                                  label: _register
                                      ? 'رقم الهاتف الأردني'
                                      : 'الهاتف (+962 / 079) أو البريد الإلكتروني',
                                  icon: Icons.phone_android_rounded,
                                  suffixIcon: Container(
                                    margin: const EdgeInsets.all(7),
                                    padding: const EdgeInsets.symmetric(
                                      horizontal: 10,
                                      vertical: 5,
                                    ),
                                    decoration: BoxDecoration(
                                      color: ZaadColors.goldLight.withValues(
                                        alpha: 0.78,
                                      ),
                                      borderRadius: BorderRadius.circular(11),
                                    ),
                                    child: const Text(
                                      '+962',
                                      style: TextStyle(
                                        fontSize: 12,
                                        fontWeight: FontWeight.w800,
                                        color: ZaadColors.brown,
                                      ),
                                    ),
                                  ),
                                ),
                                validator: (value) {
                                  if (value == null || value.trim().isEmpty) {
                                    return 'هذا الحقل مطلوب';
                                  }
                                  if ((_register || !value.contains('@')) &&
                                      !isValidJordanPhone(value)) {
                                    return 'أدخل رقم هاتف أردني (+962 أو 077 / 078 / 079)';
                                  }
                                  return null;
                                },
                              ),
                              if (_register) ...[
                                const SizedBox(height: 12),
                                TextFormField(
                                  controller: _email,
                                  keyboardType: TextInputType.emailAddress,
                                  decoration: glassInputDecoration(
                                    label: 'البريد الإلكتروني (اختياري)',
                                    icon: Icons.alternate_email_rounded,
                                  ),
                                ),
                              ],
                              const SizedBox(height: 12),
                              TextFormField(
                                controller: _password,
                                obscureText: true,
                                decoration: glassInputDecoration(
                                  label: 'كلمة المرور',
                                  icon: Icons.lock_outline_rounded,
                                ),
                                validator: (value) =>
                                    value == null || value.length < 12
                                    ? 'كلمة المرور يجب أن تكون 12 حرفًا على الأقل'
                                    : null,
                              ),
                              if (_error != null) ...[
                                const SizedBox(height: 14),
                                Container(
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 12,
                                    vertical: 10,
                                  ),
                                  decoration: BoxDecoration(
                                    color: Theme.of(context).colorScheme.error
                                        .withValues(alpha: 0.10),
                                    borderRadius: BorderRadius.circular(14),
                                    border: Border.all(
                                      color: Theme.of(context).colorScheme.error
                                          .withValues(alpha: 0.35),
                                    ),
                                  ),
                                  child: Text(
                                    _error!,
                                    textAlign: TextAlign.center,
                                    style: TextStyle(
                                      fontSize: 12,
                                      fontWeight: FontWeight.w600,
                                      color: Theme.of(
                                        context,
                                      ).colorScheme.error,
                                    ),
                                  ),
                                ),
                              ],
                              const SizedBox(height: 16),
                              FilledButton(
                                style: FilledButton.styleFrom(
                                  backgroundColor: ZaadColors.brown,
                                  foregroundColor: Colors.white,
                                  minimumSize: const Size.fromHeight(50),
                                  shape: RoundedRectangleBorder(
                                    borderRadius: BorderRadius.circular(18),
                                  ),
                                  elevation: 3,
                                ),
                                onPressed: _busy ? null : _submit,
                                child: _busy
                                    ? const SizedBox(
                                        width: 20,
                                        height: 20,
                                        child: CircularProgressIndicator(
                                          strokeWidth: 2,
                                          color: Colors.white,
                                        ),
                                      )
                                    : Text(
                                        _register ? 'إنشاء الحساب' : 'دخول',
                                        style: const TextStyle(
                                          fontSize: 14,
                                          fontWeight: FontWeight.w800,
                                        ),
                                      ),
                              ),
                              if (!_register) ...[
                                const SizedBox(height: 4),
                                TextButton(
                                  onPressed: _busy ? null : _openPasswordReset,
                                  child: const Text(
                                    'نسيت كلمة المرور؟',
                                    style: TextStyle(
                                      color: ZaadColors.brown,
                                      fontSize: 12,
                                      fontWeight: FontWeight.w700,
                                    ),
                                  ),
                                ),
                              ],
                              if (canRegister)
                                TextButton(
                                  onPressed: _busy
                                      ? null
                                      : () => setState(() {
                                          _register = !_register;
                                          _error = null;
                                        }),
                                  child: Text(
                                    _register
                                        ? 'لديك حساب؟ تسجيل الدخول'
                                        : 'إنشاء حساب جديد',
                                    style: const TextStyle(
                                      color: ZaadColors.brownDark,
                                      fontSize: 12,
                                      fontWeight: FontWeight.w700,
                                    ),
                                  ),
                                )
                              else
                                Container(
                                  margin: const EdgeInsets.only(top: 8),
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 12,
                                    vertical: 8,
                                  ),
                                  decoration: BoxDecoration(
                                    color: ZaadColors.cream.withValues(
                                      alpha: 0.78,
                                    ),
                                    borderRadius: BorderRadius.circular(14),
                                  ),
                                  child: const Text(
                                    'تقديم طلبات المطاعم والكباتن متاح عبر بوابة الويب، ويخضع لموافقة الإدارة.',
                                    textAlign: TextAlign.center,
                                    style: TextStyle(
                                      fontSize: 11,
                                      color: ZaadColors.brownSoft,
                                      fontWeight: FontWeight.w600,
                                    ),
                                  ),
                                ),
                            ],
                          ),
                        ),
                      );
                return SingleChildScrollView(
                  padding: EdgeInsets.symmetric(horizontal: hPad, vertical: 20),
                  child: ConstrainedBox(
                    constraints: BoxConstraints(
                      minHeight: (constraints.maxHeight - 40).clamp(
                        0.0,
                        double.infinity,
                      ),
                    ),
                    child: Center(
                      child: isWide
                          ? Row(
                              crossAxisAlignment: CrossAxisAlignment.center,
                              children: [
                                Expanded(flex: 5, child: heroHeader),
                                const SizedBox(width: 28),
                                Expanded(
                                  flex: 6,
                                  child: Column(
                                    mainAxisSize: MainAxisSize.min,
                                    crossAxisAlignment:
                                        CrossAxisAlignment.stretch,
                                    children: [
                                      formCard,
                                      const SizedBox(height: 14),
                                      const Text(
                                        'محمي بنظام زاد الآمن • الدفع بالعملة المحلية (د.أ)',
                                        textAlign: TextAlign.center,
                                        style: TextStyle(
                                          fontSize: 11,
                                          fontWeight: FontWeight.w700,
                                          color: Colors.white,
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              ],
                            )
                          : Column(
                              crossAxisAlignment: CrossAxisAlignment.stretch,
                              children: [
                                heroHeader,
                                const SizedBox(height: 20),
                                formCard,
                                const SizedBox(height: 16),
                                const Text(
                                  'محمي بنظام زاد الآمن • الدفع بالعملة المحلية (د.أ)',
                                  textAlign: TextAlign.center,
                                  style: TextStyle(
                                    fontSize: 10.5,
                                    fontWeight: FontWeight.w700,
                                    color: Colors.white,
                                  ),
                                ),
                              ],
                            ),
                    ),
                  ),
                );
              },
            ),
          ),
        ],
      ),
    );
  }
}

class PhoneVerificationPage extends StatefulWidget {
  const PhoneVerificationPage({
    required this.api,
    required this.user,
    required this.onVerified,
    required this.onContinue,
    required this.onLogout,
    super.key,
  });

  final AuthApi api;
  final Map<String, dynamic> user;
  final ValueChanged<Map<String, dynamic>> onVerified;
  final VoidCallback onContinue;
  final Future<void> Function() onLogout;

  @override
  State<PhoneVerificationPage> createState() => _PhoneVerificationPageState();
}

class _PhoneVerificationPageState extends State<PhoneVerificationPage> {
  final _code = TextEditingController();
  String _channel = 'phone';
  bool _busy = false;
  bool _sent = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    if (widget.user['phoneVerifiedAt'] != null &&
        widget.user['email'] is String &&
        widget.user['emailVerifiedAt'] == null) {
      _channel = 'email';
    }
  }

  @override
  void didUpdateWidget(covariant PhoneVerificationPage oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.user['phoneVerifiedAt'] != widget.user['phoneVerifiedAt'] ||
        oldWidget.user['emailVerifiedAt'] != widget.user['emailVerifiedAt']) {
      _channel = widget.user['phoneVerifiedAt'] == null ? 'phone' : 'email';
      _sent = false;
      _code.clear();
    }
  }

  @override
  void dispose() {
    _code.dispose();
    super.dispose();
  }

  Future<void> _sendCode() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await widget.api.requestContactVerification(_channel);
      if (mounted) setState(() => _sent = true);
    } on AuthException catch (error) {
      if (mounted) setState(() => _error = error.message);
    } catch (_) {
      if (mounted) setState(() => _error = 'تعذر إرسال رمز التحقق.');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _verify() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final user = await widget.api.verifyContact(_channel, _code.text.trim());
      if (mounted) widget.onVerified(user);
    } on AuthException catch (error) {
      if (mounted) setState(() => _error = error.message);
    } catch (_) {
      if (mounted) setState(() => _error = 'تعذر التحقق من الرمز.');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('التحقق من بيانات التواصل'),
        actions: [
          IconButton(
            onPressed: widget.onLogout,
            icon: const Icon(Icons.logout),
          ),
        ],
      ),
      body: LayoutBuilder(
        builder: (context, constraints) {
          final hPad = zaadHorizontalPadding(constraints.maxWidth);
          return Center(
            child: SingleChildScrollView(
              padding: EdgeInsets.symmetric(horizontal: hPad, vertical: 24),
              child: ConstrainedBox(
                constraints: BoxConstraints(
                  maxWidth: constraints.maxWidth >= 900
                      ? 680
                      : constraints.maxWidth,
                ),
                child: GlassContainer(
                  borderRadius: 28,
                  padding: const EdgeInsets.all(24),
                  child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const Text(
                  'تحقق من بيانات التواصل لإتمام الإجراءات التي تتطلب تأكيد الهوية.',
                  textAlign: TextAlign.center,
                ),
                const SizedBox(height: 16),
                if (widget.user['phoneVerifiedAt'] == null &&
                    widget.user['email'] is String &&
                    widget.user['emailVerifiedAt'] == null)
                  SegmentedButton<String>(
                    segments: const [
                      ButtonSegment(value: 'phone', label: Text('الهاتف')),
                      ButtonSegment(value: 'email', label: Text('البريد')),
                    ],
                    selected: {_channel},
                    onSelectionChanged: _busy
                        ? null
                        : (selection) => setState(() {
                            _channel = selection.first;
                            _sent = false;
                            _code.clear();
                            _error = null;
                          }),
                  ),
                const SizedBox(height: 12),
                if (_sent)
                  TextField(
                    controller: _code,
                    keyboardType: TextInputType.number,
                    maxLength: 6,
                    decoration: const InputDecoration(labelText: 'رمز التحقق'),
                  ),
                if (_error != null) ...[
                  const SizedBox(height: 8),
                  Text(
                    _error!,
                    textAlign: TextAlign.center,
                    style: TextStyle(
                      color: Theme.of(context).colorScheme.error,
                    ),
                  ),
                ],
                const SizedBox(height: 12),
                FilledButton(
                  onPressed: _busy ? null : (_sent ? _verify : _sendCode),
                  child: Text(
                    _busy
                        ? 'يرجى الانتظار...'
                        : (_sent
                              ? 'تحقق من الرمز'
                              : 'إرسال رمز ${_channel == 'phone' ? 'الهاتف' : 'البريد'}'),
                  ),
                ),
                    TextButton(
                      onPressed: widget.onContinue,
                      child: const Text('المتابعة الآن دون تحقق'),
                    ),
                  ],
                ),
              ),
            ),
          ),
        );
      },
    ),
    );
  }
}

class _PasswordResetDialog extends StatefulWidget {
  const _PasswordResetDialog({required this.api});

  final AuthApi api;

  @override
  State<_PasswordResetDialog> createState() => _PasswordResetDialogState();
}

class _PasswordResetDialogState extends State<_PasswordResetDialog> {
  final _identifier = TextEditingController();
  final _code = TextEditingController();
  final _password = TextEditingController();
  bool _requested = false;
  bool _busy = false;
  String? _message;
  String? _error;

  @override
  void dispose() {
    _identifier.dispose();
    _code.dispose();
    _password.dispose();
    super.dispose();
  }

  Future<void> _request() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await widget.api.requestPasswordReset(_identifier.text.trim());
      if (mounted) {
        setState(() {
          _requested = true;
          _message = 'إذا كانت البيانات مسجلة فسيتم إرسال رمز الاستعادة.';
        });
      }
    } on AuthException catch (error) {
      if (mounted) setState(() => _error = error.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _reset() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await widget.api.resetPassword(
        identifier: _identifier.text.trim(),
        code: _code.text.trim(),
        newPassword: _password.text,
      );
      if (mounted) {
        setState(() {
          _message = 'تم تحديث كلمة المرور. يمكنك تسجيل الدخول الآن.';
          _requested = false;
        });
      }
    } on AuthException catch (error) {
      if (mounted) setState(() => _error = error.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text('استعادة كلمة المرور'),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(
              controller: _identifier,
              decoration: const InputDecoration(
                labelText: 'الهاتف أو البريد الإلكتروني',
              ),
            ),
            if (_requested) ...[
              TextField(
                controller: _code,
                decoration: const InputDecoration(labelText: 'رمز الاستعادة'),
              ),
              TextField(
                controller: _password,
                obscureText: true,
                decoration: const InputDecoration(
                  labelText: 'كلمة المرور الجديدة',
                ),
              ),
            ],
            if (_message != null) Text(_message!),
            if (_error != null)
              Text(
                _error!,
                style: TextStyle(color: Theme.of(context).colorScheme.error),
              ),
          ],
        ),
      ),
      actions: [
        TextButton(
          onPressed: _busy ? null : () => Navigator.pop(context),
          child: const Text('إغلاق'),
        ),
        FilledButton(
          onPressed: _busy ? null : (_requested ? _reset : _request),
          child: Text(_requested ? 'تغيير كلمة المرور' : 'إرسال رمز الاستعادة'),
        ),
      ],
    );
  }
}

class _RestoreError extends StatelessWidget {
  const _RestoreError({required this.message, required this.onRetry});

  final String message;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(message, textAlign: TextAlign.center),
              const SizedBox(height: 16),
              FilledButton(
                onPressed: onRetry,
                child: const Text('إعادة المحاولة'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
