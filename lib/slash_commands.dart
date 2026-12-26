import 'package:flutter/material.dart';

class SlashCommand {
  const SlashCommand(this.name, this.icon, this.description, [this.template]);
  final String name;
  final IconData icon;
  final String description;

  /// Prompt prefix sent to the AI. Null for local commands.
  final String? template;
}

const slashCommands = <SlashCommand>[
  SlashCommand('summarize', Icons.summarize_outlined, 'Summarize text or this page', 'Summarize'),
  SlashCommand('explain', Icons.lightbulb_outline, 'Explain in simple terms', 'Explain in simple terms'),
  SlashCommand('translate', Icons.translate, 'Translate: /translate French', 'Translate into'),
  SlashCommand('rewrite', Icons.edit_outlined, 'Rewrite more clearly', 'Rewrite more clearly'),
  SlashCommand('compare', Icons.compare_arrows, 'Compare things', 'Compare'),
  SlashCommand('research', Icons.travel_explore, 'Research with web search', 'Research'),
  SlashCommand('keypoints', Icons.format_list_bulleted, 'List the key points', 'List the key points of'),
  SlashCommand('clear', Icons.cleaning_services_outlined, 'Clear messages from view'),
  SlashCommand('newchat', Icons.add_comment_outlined, 'Start a new conversation'),
];

/// Commands to suggest while the command name is still being typed.
List<SlashCommand> suggestCommands(String input) {
  if (!input.startsWith('/') || input.contains(' ')) return const [];
  final q = input.substring(1).toLowerCase();
  return slashCommands.where((c) => c.name.startsWith(q)).toList();
}

/// Exact name, or the only command that starts with what was typed.
(SlashCommand?, String) parseCommand(String input) {
  final parts = input.trim().split(RegExp(r'\s+'));
  final head = parts.first;
  final arg = input.trim().substring(head.length).trim();
  final matches = suggestCommands(head);
  final exact = matches.where((c) => '/${c.name}' == head.toLowerCase());
  if (exact.isNotEmpty) return (exact.first, arg);
  return (matches.length == 1 ? matches.first : null, arg);
}

/// Returns the prompt to send, or null if the command needs more input.
String? buildPrompt(SlashCommand c, String arg, {required bool hasPage}) {
  if (c.name == 'translate') {
    if (hasPage) return 'Translate this page into ${arg.isEmpty ? 'English' : arg}.';
    final words = arg.split(' ');
    if (words.length < 2) return null;
    return 'Translate into ${words.first}: ${words.skip(1).join(' ')}';
  }
  if (arg.isNotEmpty) return '${c.template}: $arg';
  if (!hasPage || c.name == 'compare' || c.name == 'research') return null;
  return '${c.template} this page.';
}
