import 'package:flutter_test/flutter_test.dart';
import 'package:browser_mobile/slash_commands.dart';

void main() {
  test('suggests and parses commands', () {
    expect(suggestCommands('/').length, 9);
    expect(suggestCommands('hello'), isEmpty);
    expect(parseCommand('/sum').$1?.name, 'summarize');
    expect(parseCommand('/re').$1, isNull);
    expect(parseCommand('/explain  DNS').$2, 'DNS');
  });

  test('builds prompts', () {
    final (translate, arg) = parseCommand('/translate French good morning');
    expect(buildPrompt(translate!, arg, hasPage: false),
        'Translate into French: good morning');
    final (compare, none) = parseCommand('/compare');
    expect(buildPrompt(compare!, none, hasPage: true), isNull);
  });
}
