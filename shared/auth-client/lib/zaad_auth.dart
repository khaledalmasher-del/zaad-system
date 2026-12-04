library zaad_auth;

import 'dart:convert';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:http/http.dart' as http;

export 'src/auth_gate.dart';
export 'src/zaad_shared_ui.dart';

abstract interface class TokenStore {
  Future<String?> readAccessToken();
  Future<String?> readRefreshToken();
  Future<void> saveTokens(String accessToken, String refreshToken);
  Future<String?> readValue(String key);
  Future<void> writeValue(String key, String? value);
  Future<void> clear();
}

class FlutterTokenStore implements TokenStore {
  FlutterTokenStore([FlutterSecureStorage? storage])
    : _storage = storage ?? const FlutterSecureStorage();

  static const _accessKey = 'zaad.access-token';
  static const _refreshKey = 'zaad.refresh-token';
  final FlutterSecureStorage _storage;

  @override
  Future<String?> readAccessToken() => _storage.read(key: _accessKey);

  @override
  Future<String?> readRefreshToken() => _storage.read(key: _refreshKey);

  @override
  Future<void> saveTokens(String accessToken, String refreshToken) async {
    try {
      await _storage.write(key: _accessKey, value: accessToken);
      await _storage.write(key: _refreshKey, value: refreshToken);
    } catch (_) {
      await clear();
      rethrow;
    }
  }

  @override
  Future<String?> readValue(String key) async {
    try {
      return await _storage.read(key: key);
    } catch (_) {
      return null;
    }
  }

  @override
  Future<void> writeValue(String key, String? value) async {
    try {
      if (value == null) {
        await _storage.delete(key: key);
      } else {
        await _storage.write(key: key, value: value);
      }
    } catch (_) {}
  }

  @override
  Future<void> clear() async {
    await _storage.delete(key: _accessKey);
    await _storage.delete(key: _refreshKey);
  }
}

class MemoryTokenStore implements TokenStore {
  String? _accessToken;
  String? _refreshToken;
  final Map<String, String> _kv = <String, String>{};

  @override
  Future<String?> readAccessToken() async => _accessToken;

  @override
  Future<String?> readRefreshToken() async => _refreshToken;

  @override
  Future<void> saveTokens(String accessToken, String refreshToken) async {
    _accessToken = accessToken;
    _refreshToken = refreshToken;
  }

  @override
  Future<String?> readValue(String key) async => _kv[key];

  @override
  Future<void> writeValue(String key, String? value) async {
    if (value == null) {
      _kv.remove(key);
    } else {
      _kv[key] = value;
    }
  }

  @override
  Future<void> clear() async {
    _accessToken = null;
    _refreshToken = null;
  }
}

class AuthException implements Exception {
  const AuthException(this.message);

  final String message;

  @override
  String toString() => message;
}

class AuthApi {
  AuthApi({required this.baseUrl, TokenStore? tokenStore, http.Client? client})
    : _tokenStore = tokenStore ?? FlutterTokenStore(),
      _client = client ?? http.Client();

  final String baseUrl;
  final TokenStore _tokenStore;
  final http.Client _client;
  Future<bool>? _refreshInProgress;

  Future<http.Response> get(String path) => _send('GET', path);

  Future<http.Response> post(String path, {Map<String, Object?>? body}) =>
      _send('POST', path, body: body);

  Future<http.Response> patch(String path, {Map<String, Object?>? body}) =>
      _send('PATCH', path, body: body);

  Future<http.Response> put(String path, {Map<String, Object?>? body}) =>
      _send('PUT', path, body: body);

  Future<http.Response> delete(String path) => _send('DELETE', path);

  Future<dynamic> getJson(String path) async => decodeJsonResponse(await get(path));

  Future<dynamic> postJson(String path, {Map<String, Object?>? body}) async =>
      decodeJsonResponse(await post(path, body: body));

  Future<dynamic> patchJson(String path, {Map<String, Object?>? body}) async =>
      decodeJsonResponse(await patch(path, body: body));

  Future<dynamic> putJson(String path, {Map<String, Object?>? body}) async =>
      decodeJsonResponse(await put(path, body: body));

  Future<dynamic> deleteJson(String path) async =>
      decodeJsonResponse(await delete(path));

  dynamic decodeJsonResponse(http.Response response) {
    final payload = _decodeResponse(response);
    return payload['data'];
  }

  Future<void> saveJsonCache(String key, Object? value) async {
    if (value == null) {
      await _tokenStore.writeValue(key, null);
      return;
    }
    await _tokenStore.writeValue(key, jsonEncode(value));
  }

  Future<Map<String, dynamic>?> readJsonCache(String key) async {
    final raw = await _tokenStore.readValue(key);
    if (raw == null || raw.isEmpty) return null;
    try {
      final decoded = jsonDecode(raw);
      if (decoded is Map) return Map<String, dynamic>.from(decoded);
    } catch (_) {}
    return null;
  }

  Future<Map<String, dynamic>?> restoreSession() async {
    final access = await _tokenStore.readAccessToken();
    final refresh = await _tokenStore.readRefreshToken();
    if (access == null && refresh == null) return null;

    final response = await get('/auth/me');
    if (response.statusCode == 401) {
      await _tokenStore.clear();
      return null;
    }
    final payload = _decodeResponse(response);
    final user = payload['data'];
    if (user is! Map) {
      throw const AuthException('استجابة الحساب غير صالحة');
    }
    return Map<String, dynamic>.from(user);
  }

  Future<Map<String, dynamic>> login({
    required String login,
    required String password,
  }) async {
    final payload = await _postUnauthenticated('/auth/login', {
      'login': login,
      'password': password,
    });
    await _saveSession(payload);
    return _sessionUser(payload);
  }

  Future<Map<String, dynamic>> registerCustomer({
    required String fullName,
    required String phone,
    String? email,
    required String password,
  }) async {
    final payload = await _postUnauthenticated('/auth/register', {
      'role': 'customer',
      'fullName': fullName,
      'phone': phone,
      if (email != null && email.trim().isNotEmpty) 'email': email.trim(),
      'password': password,
    });
    await _saveSession(payload);
    return _sessionUser(payload);
  }

  Future<void> requestContactVerification(String channel) async {
    _decodeResponse(
      await post('/auth/otp/request', body: {'channel': channel}),
    );
  }

  Future<Map<String, dynamic>> verifyContact(
    String channel,
    String code,
  ) async {
    final payload = _decodeResponse(
      await post('/auth/otp/verify', body: {'channel': channel, 'code': code}),
    );
    final user = payload['data'];
    if (user is! Map) {
      throw const AuthException('استجابة التحقق غير صالحة');
    }
    return Map<String, dynamic>.from(user);
  }

  Future<void> requestPasswordReset(String identifier) async {
    _decodeResponse(
      await _send(
        'POST',
        '/auth/password/forgot',
        body: {'identifier': identifier},
        authenticated: false,
      ),
    );
  }

  Future<void> resetPassword({
    required String identifier,
    required String code,
    required String newPassword,
  }) async {
    _decodeResponse(
      await _send(
        'POST',
        '/auth/password/reset',
        body: {
          'identifier': identifier,
          'code': code,
          'newPassword': newPassword,
        },
        authenticated: false,
      ),
    );
  }

  Future<void> logout() async {
    try {
      await post('/auth/logout');
    } finally {
      await _tokenStore.clear();
    }
  }

  Future<http.Response> _send(
    String method,
    String path, {
    Map<String, Object?>? body,
    bool authenticated = true,
    bool retryAfterRefresh = true,
  }) async {
    final accessToken = authenticated
        ? await _tokenStore.readAccessToken()
        : null;
    final response = await _sendRaw(method, path, body, accessToken);
    if (!authenticated || response.statusCode != 401 || !retryAfterRefresh) {
      return response;
    }

    final currentAccess = await _tokenStore.readAccessToken();
    if (currentAccess == accessToken) {
      final refreshed = await _refreshSession();
      if (!refreshed) return response;
    }
    final retryToken = await _tokenStore.readAccessToken();
    return _sendRaw(method, path, body, retryToken);
  }

  Future<http.Response> _sendRaw(
    String method,
    String path,
    Map<String, Object?>? body,
    String? accessToken,
  ) {
    final uri = Uri.parse('$baseUrl${path.startsWith('/') ? path : '/$path'}');
    final headers = <String, String>{'accept': 'application/json'};
    if (body != null) headers['content-type'] = 'application/json';
    if (accessToken != null) headers['authorization'] = 'Bearer $accessToken';
    final encodedBody = body == null ? null : jsonEncode(body);

    return switch (method) {
      'GET' =>
        _client.get(uri, headers: headers).timeout(const Duration(seconds: 20)),
      'POST' =>
        _client
            .post(uri, headers: headers, body: encodedBody)
            .timeout(const Duration(seconds: 20)),
      'PATCH' =>
        _client
            .patch(uri, headers: headers, body: encodedBody)
            .timeout(const Duration(seconds: 20)),
      'PUT' =>
        _client
            .put(uri, headers: headers, body: encodedBody)
            .timeout(const Duration(seconds: 20)),
      'DELETE' =>
        _client.delete(uri, headers: headers).timeout(const Duration(seconds: 20)),
      _ => throw ArgumentError.value(method, 'method'),
    };
  }

  Future<Map<String, dynamic>> _postUnauthenticated(
    String path,
    Map<String, Object?> body,
  ) async {
    final response = await _send(
      'POST',
      path,
      body: body,
      authenticated: false,
    );
    return _decodeResponse(response);
  }

  Future<bool> _refreshSession() async {
    final running = _refreshInProgress;
    if (running != null) return running;

    final refreshFuture = _performRefresh();
    _refreshInProgress = refreshFuture;
    try {
      return await refreshFuture;
    } finally {
      if (identical(_refreshInProgress, refreshFuture)) {
        _refreshInProgress = null;
      }
    }
  }

  Future<bool> _performRefresh() async {
    final refreshToken = await _tokenStore.readRefreshToken();
    if (refreshToken == null) return false;
    final response = await _sendRaw('POST', '/auth/refresh', {
      'refreshToken': refreshToken,
    }, null);
    if (response.statusCode < 200 || response.statusCode >= 300) {
      await _tokenStore.clear();
      return false;
    }
    final payload = _decodeResponse(response);
    await _saveSession(payload);
    return true;
  }

  Future<void> _saveSession(Map<String, dynamic> payload) async {
    final data = payload['data'];
    if (data is! Map ||
        data['accessToken'] is! String ||
        data['refreshToken'] is! String) {
      throw const AuthException('لم يُرجع الخادم رموز جلسة صالحة');
    }
    await _tokenStore.saveTokens(
      data['accessToken'] as String,
      data['refreshToken'] as String,
    );
  }

  Map<String, dynamic> _sessionUser(Map<String, dynamic> payload) {
    final data = payload['data'];
    if (data is! Map || data['user'] is! Map) {
      throw const AuthException('بيانات الحساب غير صالحة');
    }
    return Map<String, dynamic>.from(data['user'] as Map);
  }

  Map<String, dynamic> _decodeResponse(http.Response response) {
    dynamic decoded;
    try {
      decoded = jsonDecode(response.body);
    } on FormatException {
      throw AuthException('استجابة الخادم غير صالحة (${response.statusCode})');
    }
    if (decoded is! Map<String, dynamic>) {
      throw const AuthException('استجابة الخادم غير صالحة');
    }
    if (response.statusCode < 200 || response.statusCode >= 300) {
      final message = decoded['message'];
      throw AuthException(
        message is String
            ? message
            : 'تعذر إكمال الطلب (${response.statusCode})',
      );
    }
    return decoded;
  }
}
